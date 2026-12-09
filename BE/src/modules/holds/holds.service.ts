import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  enumerateSlotStarts,
  HOLD_TTL_MINUTES,
  type CheckoutContactInput,
  type CheckoutPaymentDto,
  type CreateHoldInput,
  type HoldDto,
} from '@sango/shared';
import { AppException } from '../../common/exceptions/app.exception';
import { isPrismaUniqueError } from '../../common/utils/prisma-errors';
import { PrismaService } from '../../prisma/prisma.service';
import { BookingsService } from '../bookings/bookings.service';
import { SlotLockService } from '../bookings/slot-lock.service';
import { PaymentsService } from '../payments/payments.service';
import { PricingService } from '../pricing/pricing.service';
import { OwnerPaymentSettingsService } from '../stats/owner-payment-settings.service';

const HOLD_PURGE_ADVISORY_LOCK_KEY = 7291002;
const HOLD_PURGE_BATCH_SIZE = 50;
const AUTO_PAYMENT_GRACE_MS = 2 * 60_000;
const REHOLD_WINDOW_MS = 20 * 60_000;
const MAX_REHOLDS_IN_WINDOW = 3;

function invalidPaymentHold() {
  return new AppException(
    HttpStatus.CONFLICT,
    'HOLD_EXPIRED',
    'Giữ chỗ không còn hợp lệ. Vui lòng chọn lại khung giờ.',
  );
}

@Injectable()
export class HoldsService {
  private readonly logger = new Logger(HoldsService.name);
  private readonly reholdHistory = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly bookingsService: BookingsService,
    private readonly slotLockService: SlotLockService,
    private readonly pricingService: PricingService,
    private readonly paymentSettings: OwnerPaymentSettingsService,
    private readonly payments: PaymentsService,
  ) {}

  private assertReholdAllowed(userId: string, courtId: string, startAt: Date, now: Date): void {
    const key = `${userId}:${courtId}:${startAt.toISOString()}`;
    const cutoff = now.getTime() - REHOLD_WINDOW_MS;
    const recent = (this.reholdHistory.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= MAX_REHOLDS_IN_WINDOW) {
      throw new AppException(
        HttpStatus.TOO_MANY_REQUESTS,
        'TOO_MANY_REQUESTS',
        'Bạn đã giữ khung giờ này quá nhiều lần trong 20 phút qua. Vui lòng thử lại sau ít phút.',
      );
    }
  }

  private recordRehold(userId: string, courtId: string, startAt: Date, now: Date): void {
    const key = `${userId}:${courtId}:${startAt.toISOString()}`;
    const cutoff = now.getTime() - REHOLD_WINDOW_MS;
    const recent = (this.reholdHistory.get(key) ?? []).filter((ts) => ts > cutoff);
    recent.push(now.getTime());
    this.reholdHistory.set(key, recent);
    if (this.reholdHistory.size > 1000) {
      for (const [entryKey, timestamps] of this.reholdHistory.entries()) {
        const filtered = timestamps.filter((ts) => ts > cutoff);
        if (filtered.length === 0) this.reholdHistory.delete(entryKey);
        else this.reholdHistory.set(entryKey, filtered);
      }
    }
  }

  /**
   * Read-only payment summary for GET /holds/:id/payment (no FOR UPDATE, no DB write),
   * or transactional quote issuance for POST /holds/:id/payment when `contact` is supplied.
   */
  async getPayment(
    holdId: string,
    userId: string,
    contact?: CheckoutContactInput,
  ): Promise<CheckoutPaymentDto> {
    if (!contact) {
      return this.getPaymentReadOnly(holdId, userId);
    }

    return this.prisma.$transaction(async (tx) => {
      // Use the same customer → court lock order as hold replacement and booking.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      const now = new Date();
      const hold = await tx.bookingHold.findFirst({
        where: { id: holdId, userId, expiresAt: { gt: now } },
        select: {
          courtId: true,
          startAt: true,
          endAt: true,
          expiresAt: true,
          court: {
            select: {
              id: true,
              venueId: true,
              venue: { select: { ownerId: true } },
            },
          },
        },
      });
      if (!hold) throw invalidPaymentHold();

      await this.bookingsService.assertSlotsBookable(
        tx,
        { id: hold.court.id, venueId: hold.court.venueId },
        hold.startAt,
        hold.endAt,
        now,
      );

      const checkedAt = new Date();
      if (hold.expiresAt <= checkedAt) throw invalidPaymentHold();
      if (hold.startAt <= checkedAt) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'SLOT_UNAVAILABLE',
          'Không thể đặt khung giờ đã qua',
        );
      }
      const slotStarts = enumerateSlotStarts(hold.startAt, hold.endAt);
      const lockCount = await tx.slotLock.count({
        where: {
          holdId,
          courtId: hold.courtId,
          startAt: { in: slotStarts },
          expiresAt: { gt: checkedAt },
        },
      });
      if (lockCount !== slotStarts.length) throw invalidPaymentHold();

      const quote = await this.pricingService.quote(hold.courtId, hold.startAt, hold.endAt, tx);
      const transfer = await this.paymentSettings.get(hold.court.venue.ownerId, tx);
      if (hold.expiresAt <= new Date()) throw invalidPaymentHold();

      const vietQr = await this.payments.quote(tx, {
        customerId: userId,
        ownerId: hold.court.venue.ownerId,
        quoteKey: `hold:${holdId}`,
        amount: quote.total,
        expiresAt: new Date(Math.min(+hold.expiresAt, +hold.startAt)),
        transfer,
        checkoutRequest: {
          kind: 'booking',
          input: {
            ...contact,
            holdId,
            courtId: hold.courtId,
            startAt: hold.startAt.toISOString(),
            endAt: hold.endAt.toISOString(),
          },
        },
      });
      return { totalPrice: quote.total, transfer, vietQr };
    });
  }

  private async getPaymentReadOnly(holdId: string, userId: string): Promise<CheckoutPaymentDto> {
    const now = new Date();
    const hold = await this.prisma.bookingHold.findFirst({
      where: { id: holdId, userId, expiresAt: { gt: now } },
      select: {
        courtId: true,
        startAt: true,
        endAt: true,
        expiresAt: true,
        court: {
          select: {
            id: true,
            isActive: true,
            venueId: true,
            venue: {
              select: {
                ownerId: true,
                status: true,
                owner: { select: { status: true, ownerStatus: true } },
              },
            },
          },
        },
      },
    });
    if (!hold) throw invalidPaymentHold();
    if (
      hold.court.isActive === false ||
      (hold.court.venue.status && hold.court.venue.status !== 'ACTIVE') ||
      (hold.court.venue.owner &&
        (hold.court.venue.owner.status !== 'ACTIVE' ||
          hold.court.venue.owner.ownerStatus !== 'APPROVED'))
    ) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Sân không còn hoạt động');
    }
    if (hold.startAt <= now) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SLOT_UNAVAILABLE',
        'Không thể đặt khung giờ đã qua',
      );
    }

    const slotStarts = enumerateSlotStarts(hold.startAt, hold.endAt);
    const lockCount = await this.prisma.slotLock.count({
      where: {
        holdId,
        courtId: hold.courtId,
        startAt: { in: slotStarts },
        expiresAt: { gt: now },
      },
    });
    if (lockCount !== slotStarts.length) throw invalidPaymentHold();

    const [quote, transfer] = await Promise.all([
      this.pricingService.quote(hold.courtId, hold.startAt, hold.endAt),
      this.paymentSettings.get(hold.court.venue.ownerId),
    ]);

    const vietQr = await this.payments.findExistingQuote?.(
      userId,
      `hold:${holdId}`,
      quote.total,
      transfer,
      now,
    );
    return {
      totalPrice: quote.total,
      transfer,
      ...(vietQr ? { vietQr } : {}),
    };
  }

  async createHold(userId: string, input: CreateHoldInput): Promise<HoldDto> {
    const startAt = new Date(input.startAt);
    const endAt = new Date(input.endAt);
    const nowForCooldown = new Date();
    this.assertReholdAllowed(userId, input.courtId, startAt, nowForCooldown);

    try {
      const hold = await this.prisma.$transaction(
        async (tx) => {
          // Serialize a customer's hold replacement with checkout. Lock all affected courts
          // in deterministic order before cascading deletes touch their SlotLock rows.
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
          const previousHolds = await tx.bookingHold.findMany({
            where: { userId },
            select: { id: true, courtId: true },
          });
          const courtIds = [
            ...new Set([input.courtId, ...previousHolds.map((h) => h.courtId)]),
          ].sort();
          await tx.$queryRaw`SELECT id FROM "Court" WHERE id IN (${Prisma.join(courtIds)}) ORDER BY id FOR UPDATE`;
          const now = new Date();

          // Protect any previous hold that already has an active automatic payment awaiting bank confirmation.
          for (const prev of previousHolds) {
            if (await this.payments.keepsHold(tx, prev.id, userId, now)) {
              throw new AppException(
                HttpStatus.CONFLICT,
                'CONFLICT',
                'Bạn đang có giao dịch thanh toán chờ xác nhận. Vui lòng hoàn tất hoặc chờ hết hạn trước khi giữ khung mới.',
              );
            }
          }

          const expiresAt = new Date(now.getTime() + HOLD_TTL_MINUTES * 60_000);
          // 1. Xóa hold cũ của user (cascade xóa SlotLock)
          await tx.bookingHold.deleteMany({ where: { userId } });

          // 2. Kiểm tra court, venue và chủ sân active/approved
          const court = await tx.court.findUnique({
            where: { id: input.courtId },
            include: {
              venue: {
                select: {
                  id: true,
                  status: true,
                  owner: { select: { status: true, ownerStatus: true } },
                },
              },
            },
          });
          if (
            !court ||
            !court.isActive ||
            court.venue.status !== 'ACTIVE' ||
            court.venue.owner.status !== 'ACTIVE' ||
            court.venue.owner.ownerStatus !== 'APPROVED'
          ) {
            throw new AppException(
              HttpStatus.NOT_FOUND,
              'NOT_FOUND',
              'Sân con không tồn tại hoặc đã ngừng hoạt động',
            );
          }

          // 3. assertSlotsBookable
          await this.bookingsService.assertSlotsBookable(
            tx,
            { id: court.id, venueId: court.venueId },
            startAt,
            endAt,
            now,
          );

          // 4. Purge expired hold locks cho các khung này
          const slotStarts = enumerateSlotStarts(startAt, endAt);
          await this.slotLockService.purgeExpiredHoldLocks(tx, input.courtId, slotStarts, now);

          // 5. Tạo BookingHold + SlotLock
          const created = await tx.bookingHold.create({
            data: {
              userId,
              courtId: input.courtId,
              startAt,
              endAt,
              expiresAt,
            },
          });

          await tx.slotLock.createMany({
            data: slotStarts.map((s) => ({
              courtId: input.courtId,
              startAt: s,
              holdId: created.id,
              bookingId: null,
              expiresAt,
            })),
          });

          return created;
        },
        { timeout: 10_000 },
      );

      this.recordRehold(userId, input.courtId, startAt, nowForCooldown);

      return {
        id: hold.id,
        courtId: hold.courtId,
        startAt: hold.startAt.toISOString(),
        endAt: hold.endAt.toISOString(),
        expiresAt: hold.expiresAt.toISOString(),
      };
    } catch (error) {
      if (isPrismaUniqueError(error)) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'SLOT_ALREADY_BOOKED',
          'Khung giờ bạn chọn đã có người giữ hoặc đặt. Vui lòng chọn khung khác.',
        );
      }
      throw error;
    }
  }

  async deleteHold(holdId: string, userId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      const hold = await tx.bookingHold.findUnique({ where: { id: holdId } });
      if (!hold) throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Giữ chỗ không tồn tại');
      if (hold.userId !== userId) {
        throw new AppException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'Bạn không có quyền xóa giữ chỗ này',
        );
      }
      if (await this.payments.keepsHold(tx, holdId, userId)) return;
      await tx.$queryRaw`SELECT id FROM "Court" WHERE id = ${hold.courtId} FOR UPDATE`;
      await tx.bookingHold.delete({ where: { id: holdId } });
    });
  }

  @Cron(CronExpression.EVERY_MINUTE, { waitForCompletion: true })
  async purgeExpiredHolds(): Promise<void> {
    const lockRows = await this.prisma.$queryRaw<Array<{ locked: boolean }>>`
      SELECT pg_try_advisory_lock(${HOLD_PURGE_ADVISORY_LOCK_KEY}) AS locked
    `;
    if (lockRows?.[0]?.locked === false) return;

    try {
      const now = new Date();
      const expired = await this.prisma.bookingHold.findMany({
        where: { expiresAt: { lte: now } },
        select: { id: true, userId: true, courtId: true, expiresAt: true },
        orderBy: { expiresAt: 'asc' },
        take: HOLD_PURGE_BATCH_SIZE,
      });
      if (!expired.length) return;

      // Keep holds with an unsubmitted automatic payment for a 2-minute grace window after expiry.
      const graceCutoff = new Date(now.getTime() - AUTO_PAYMENT_GRACE_MS);
      const recentlyExpiredIds = expired
        .filter((h) => h.expiresAt.getTime() >= graceCutoff.getTime())
        .map((h) => h.id);
      const protectedHoldIds = new Set<string>();
      if (recentlyExpiredIds.length > 0 && this.prisma.bookingPayment) {
        const autoPayments = await this.prisma.bookingPayment.findMany({
          where: {
            verificationEnabled: true,
            submittedAt: null,
            quoteKey: { in: recentlyExpiredIds.map((id) => `hold:${id}`) },
          },
          select: { quoteKey: true },
        });
        for (const p of autoPayments ?? []) {
          if (p.quoteKey.startsWith('hold:')) {
            protectedHoldIds.add(p.quoteKey.slice('hold:'.length));
          }
        }
      }

      const deletable = expired.filter((h) => !protectedHoldIds.has(h.id));
      if (!deletable.length) return;

      const result = await this.prisma.$transaction(async (tx) => {
        const userIds = [...new Set(deletable.map((hold) => hold.userId))].sort();
        const courtIds = [...new Set(deletable.map((hold) => hold.courtId))].sort();
        await tx.$queryRaw`SELECT id FROM "User" WHERE id IN (${Prisma.join(userIds)}) ORDER BY id FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM "Court" WHERE id IN (${Prisma.join(courtIds)}) ORDER BY id FOR UPDATE`;
        return tx.bookingHold.deleteMany({
          where: { id: { in: deletable.map((hold) => hold.id) }, expiresAt: { lte: now } },
        });
      });
      if (result.count > 0) {
        this.logger.log(`Đã xóa ${result.count} giữ chỗ hết hạn`);
      }
    } finally {
      try {
        await this.prisma.$queryRaw`SELECT pg_advisory_unlock(${HOLD_PURGE_ADVISORY_LOCK_KEY})`;
      } catch {
        // Ignore unlock error if session was recycled
      }
    }
  }
}
