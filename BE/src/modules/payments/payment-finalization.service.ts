import { HttpException, Injectable, Logger, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { checkoutRequestSchema } from '@sango/shared';
import { AppEvents, type PaymentReviewEventPayload } from '../../common/events/app-events';
import { PrismaService } from '../../prisma/prisma.service';
import { BookingsService } from '../bookings/bookings.service';
import { RecurringService } from '../recurring/recurring.service';

const FINALIZATION_ADVISORY_LOCK_KEY = 7291001;

@Injectable()
export class PaymentFinalizationService {
  private readonly logger = new Logger(PaymentFinalizationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly recurring: RecurringService,
    @Optional() private readonly eventEmitter?: EventEmitter2,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, { waitForCompletion: true })
  async resumeBankHubOrders() {
    const lockRows = await this.prisma.$queryRaw<Array<{ locked: boolean }>>`
      SELECT pg_try_advisory_lock(${FINALIZATION_ADVISORY_LOCK_KEY}) AS locked
    `;
    if (lockRows?.[0]?.locked === false) return;

    try {
      const pending = await this.prisma.bookingPayment.findMany({
        where: {
          verificationEnabled: true,
          paidAt: { not: null },
          submittedAt: null,
          completionFailedAt: null,
        },
        select: { code: true },
        orderBy: { paidAt: 'asc' },
        take: 20,
      });
      for (const { code } of pending) {
        try {
          await this.finalize(code);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          this.logger.warn(`Payment order finalization will be retried for ${code}: ${message}`);
        }
      }
    } finally {
      try {
        await this.prisma.$queryRaw`SELECT pg_advisory_unlock(${FINALIZATION_ADVISORY_LOCK_KEY})`;
      } catch {
        // Ignore unlock error if session was recycled
      }
    }
  }

  async finalize(code: string) {
    const payment = await this.prisma.bookingPayment.findFirst({
      where: { code, verificationEnabled: true, submittedAt: null, completionFailedAt: null },
    });
    if (!payment?.paidAt || payment.submittedAt || payment.completionFailedAt) return;
    const request = checkoutRequestSchema.safeParse(payment.checkoutRequest);
    if (!request.success) {
      await this.flagForReview(code, 'Dữ liệu yêu cầu đặt sân không hợp lệ.');
      return;
    }

    const paymentFields = { paymentCode: code, expectedTotalPrice: payment.amount };
    try {
      if (request.data.kind === 'booking') {
        await this.bookings.createBooking(payment.customerId, {
          ...request.data.input,
          ...paymentFields,
        });
      } else {
        await this.recurring.create(payment.customerId, {
          ...request.data.input,
          ...paymentFields,
        });
      }
    } catch (error) {
      // SePay retries transient failures. A business conflict needs manual reconciliation.
      if (!(error instanceof HttpException) || error.getStatus() >= 500) throw error;
      await this.flagForReview(code, error.message);
    }
  }

  private async flagForReview(code: string, reason?: string) {
    const failureReason =
      reason ??
      'Không thể tự động hoàn tất đơn đặt sau khi nhận thanh toán. Cần đối soát thủ công.';
    const updated = await this.prisma.bookingPayment.updateMany({
      where: { code, submittedAt: null, completionFailedAt: null },
      data: { completionFailedAt: new Date(), failureReason },
    });
    if (!updated || updated.count > 0) {
      this.eventEmitter?.emit(AppEvents.PaymentNeedsReview, {
        paymentCode: code,
        reason: failureReason,
      } satisfies PaymentReviewEventPayload);
    }
  }
}
