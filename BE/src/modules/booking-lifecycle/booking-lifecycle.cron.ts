import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { BookingLifecycleService } from './booking-lifecycle.service';

const LIFECYCLE_CRON_LOCK_ID = 48201941;
/** Ân hạn 2 giờ sau giờ kết thúc để chủ sân có thời gian đánh dấu NO_SHOW trước khi tự động hoàn thành. */
export const AUTO_COMPLETE_GRACE_MS = 2 * 60 * 60 * 1000;

@Injectable()
export class BookingLifecycleCron {
  private readonly logger = new Logger(BookingLifecycleCron.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bookingLifecycleService: BookingLifecycleService,
  ) {}

  @Cron('*/10 * * * *', { waitForCompletion: true })
  async handleLifecycleTransitions(): Promise<{ completed: number; rejected: number }> {
    const lockRows = await this.prisma.$queryRaw<{ locked: boolean }[]>`
      SELECT pg_try_advisory_lock(${LIFECYCLE_CRON_LOCK_ID}) AS locked
    `;
    if (!lockRows?.[0]?.locked) {
      return { completed: 0, rejected: 0 };
    }

    try {
      const now = new Date();
      const autoCompleteCutoff = new Date(now.getTime() - AUTO_COMPLETE_GRACE_MS);

      const [toComplete, toReject] = await Promise.all([
        this.prisma.booking.findMany({
          where: { status: 'CONFIRMED', endAt: { lte: autoCompleteCutoff } },
          select: { id: true },
          orderBy: { startAt: 'asc' },
          take: 100,
        }),
        this.prisma.booking.findMany({
          where: {
            status: 'PENDING',
            startAt: { lte: now },
            OR: [{ paymentCode: null }, { payment: { paidAt: null } }],
          },
          select: { id: true },
          orderBy: { startAt: 'asc' },
          take: 100,
        }),
      ]);

      let completed = 0;
      for (const item of toComplete) {
        try {
          await this.bookingLifecycleService.transition(item.id, 'COMPLETED', 'SYSTEM', undefined, {
            now,
          });
          completed += 1;
        } catch (error) {
          this.logger.warn(`Không thể tự động hoàn thành đơn ${item.id}: ${String(error)}`);
        }
      }

      let rejected = 0;
      for (const item of toReject) {
        try {
          await this.bookingLifecycleService.transition(item.id, 'REJECTED', 'SYSTEM', undefined, {
            now,
            reason: 'Quá hạn xác nhận',
          });
          rejected += 1;
        } catch (error) {
          this.logger.warn(`Không thể tự động từ chối đơn ${item.id}: ${String(error)}`);
        }
      }

      if (completed > 0 || rejected > 0) {
        this.logger.log(`Cron vòng đời đơn: hoàn thành ${completed}, quá hạn từ chối ${rejected}`);
      }

      return { completed, rejected };
    } finally {
      await this.prisma.$queryRaw`SELECT pg_advisory_unlock(${LIFECYCLE_CRON_LOCK_ID})`.catch(
        (error: unknown) => {
          this.logger.warn(
            `Không thể giải phóng advisory lock cron vòng đời đơn: ${String(error)}`,
          );
        },
      );
    }
  }
}
