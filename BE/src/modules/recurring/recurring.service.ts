import { HttpStatus, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import {
  addDaysToDateStr,
  enumerateSlotStarts,
  HOLD_TTL_MINUTES,
  toVnParts,
  vnDateMinuteToUtc,
  type AuthUser,
  type CancelRecurringResultDto,
  type ConfirmRecurringResultDto,
  type CreateRecurringInput,
  type CreateRecurringResultDto,
  type RecurringConflictReason,
  type RecurringHoldDto,
  type RecurringHoldInput,
  type RecurringPaymentDto,
  type RecurringPaymentInput,
  type RecurringPreviewDto,
  type RecurringPreviewInput,
  type RecurringPreviewItemDto,
  type RecurringSeriesDto,
} from '@sango/shared';
import { AppEvents, type RecurringEventPayload } from '../../common/events/app-events';
import { AppException } from '../../common/exceptions/app.exception';
import { isPrismaUniqueError } from '../../common/utils/prisma-errors';
import { PrismaService } from '../../prisma/prisma.service';
import { generateDaySlots } from '../availability/slot-generator';
import { BookingLifecycleService } from '../booking-lifecycle/booking-lifecycle.service';
import { evaluateCancellation } from '../booking-lifecycle/cancellation-policy';
import { bookingDtoInclude, toBookingDto } from '../bookings/bookings.mapper';
import { BookingsService } from '../bookings/bookings.service';
import { SlotLockService } from '../bookings/slot-lock.service';
import { PaymentsService, recurringPaymentKey } from '../payments/payments.service';
import { calculatePrice, type PricingInput } from '../pricing/pricing.calculator';
import { PricingService } from '../pricing/pricing.service';
import { OwnerPaymentSettingsService } from '../stats/owner-payment-settings.service';
import { buildWeeklyOccurrences } from './recurring-dates';
import { recurringSeriesInclude, toRecurringSeriesDto } from './recurring.mapper';

const AUTOMATIC_PAYMENT_HOLD_TTL_MS = 10 * 60_000;

function getAppExceptionCode(error: unknown): string | undefined {
  if (!(error instanceof AppException)) return undefined;
  const body = error.getResponse();
  if (typeof body === 'object' && body !== null && 'code' in body) {
    const code = (body as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

function isBookingCodeUniqueError(error: unknown): boolean {
  if (!isPrismaUniqueError(error)) return false;
  const meta = error.meta as { target?: string[] | string } | undefined;
  const target = meta?.target;
  if (Array.isArray(target)) return target.includes('code');
  if (typeof target === 'string') return target.includes('code');
  return false;
}

function extractRecurringHoldIds(checkoutRequest: Prisma.JsonValue | null): string[] {
  if (
    typeof checkoutRequest !== 'object' ||
    checkoutRequest === null ||
    Array.isArray(checkoutRequest)
  ) {
    return [];
  }
  const req = checkoutRequest as Record<string, unknown>;
  if (req.kind !== 'recurring') return [];
  const input = req.input;
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return [];
  const holdIds = (input as Record<string, unknown>).holdIds;
  if (!Array.isArray(holdIds)) return [];
  return holdIds.filter((item): item is string => typeof item === 'string');
}

export interface RejectRecurringResultDto {
  series: RecurringSeriesDto;
  rejectedCount: number;
}

@Injectable()
export class RecurringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookingsService: BookingsService,
    private readonly slotLockService: SlotLockService,
    private readonly pricingService: PricingService,
    private readonly bookingLifecycleService: BookingLifecycleService,
    private readonly eventEmitter: EventEmitter2,
    private readonly paymentSettings: OwnerPaymentSettingsService,
    private readonly payments: PaymentsService,
  ) {}

  private async buildPreview(input: RecurringPreviewInput, customerId?: string) {
    const court = await this.prisma.court.findUnique({
      where: { id: input.courtId },
      select: {
        id: true,
        name: true,
        sport: true,
        isActive: true,
        basePricePerHour: true,
        venueId: true,
        venue: { select: { name: true, slug: true, status: true, ownerId: true } },
      },
    });

    if (!court || !court.isActive || court.venue.status !== 'ACTIVE') {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'Sân con không tồn tại hoặc ngừng hoạt động',
      );
    }

    const now = new Date();
    const maxAdvanceMs = 60 * 24 * 60 * 60 * 1000;
    const firstStartAt = vnDateMinuteToUtc(input.firstDate, input.startMinute);
    if (firstStartAt.getTime() - now.getTime() > maxAdvanceMs) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SLOT_UNAVAILABLE',
        'Ngày bắt đầu lịch cố định chỉ được đặt trước tối đa 60 ngày',
      );
    }

    const occurrences = buildWeeklyOccurrences(
      input.firstDate,
      input.startMinute,
      input.slotCount,
      input.weeks,
    );

    if (occurrences.length === 0) {
      return { court, items: [] as RecurringPreviewItemDto[], totalAvailablePrice: 0 };
    }

    const minStartAt = occurrences[0].startAt;
    const maxEndAt = occurrences[occurrences.length - 1].endAt;
    const allSlotStarts = occurrences.flatMap((occ) => enumerateSlotStarts(occ.startAt, occ.endAt));

    const [openingHours, maintenanceBlocks, slotLocks, priceRules] = await Promise.all([
      this.prisma.openingHour.findMany({
        where: { venueId: court.venueId },
      }),
      this.prisma.maintenanceBlock.findMany({
        where: {
          courtId: court.id,
          startAt: { lt: maxEndAt },
          endAt: { gt: minStartAt },
        },
        select: { startAt: true, endAt: true },
      }),
      this.prisma.slotLock.findMany({
        where: {
          courtId: court.id,
          startAt: { in: allSlotStarts },
        },
        select: {
          startAt: true,
          bookingId: true,
          holdId: true,
          expiresAt: true,
          hold: { select: { userId: true } },
        },
      }),
      this.prisma.priceRule.findMany({
        where: { courtId: court.id },
        select: {
          dayType: true,
          startMinute: true,
          endMinute: true,
          pricePerHour: true,
          label: true,
        },
      }),
    ]);

    const daySlotCache = new Map<string, Set<number>>();
    const getDaySlotStarts = (dateStr: string): Set<number> => {
      const cached = daySlotCache.get(dateStr);
      if (cached) return cached;
      const set = new Set(
        generateDaySlots(openingHours, dateStr).map((slot) => slot.startAt.getTime()),
      );
      daySlotCache.set(dateStr, set);
      return set;
    };

    const isWithinOpeningHours = (slotStarts: readonly Date[]): boolean => {
      if (slotStarts.length === 0) return false;
      const { dateStr } = toVnParts(slotStarts[0]);
      const todaySlots = getDaySlotStarts(dateStr);
      if (slotStarts.every((start) => todaySlots.has(start.getTime()))) {
        return true;
      }
      const prevSlots = getDaySlotStarts(addDaysToDateStr(dateStr, -1));
      return slotStarts.every((start) => prevSlots.has(start.getTime()));
    };

    const lockByStartMs = new Map<number, (typeof slotLocks)[number]>();
    for (const lock of slotLocks) {
      lockByStartMs.set(lock.startAt.getTime(), lock);
    }

    const pricingInput: PricingInput = {
      basePricePerHour: court.basePricePerHour,
      rules: priceRules,
    };

    const items: RecurringPreviewItemDto[] = [];
    let totalAvailablePrice = 0;

    for (const occ of occurrences) {
      let reason: RecurringConflictReason | null = null;
      let price: number | null = null;
      const slotStarts = enumerateSlotStarts(occ.startAt, occ.endAt);

      if (occ.startAt.getTime() <= now.getTime()) {
        reason = 'PAST';
      } else if (!isWithinOpeningHours(slotStarts)) {
        reason = 'CLOSED';
      } else if (
        maintenanceBlocks.some(
          (block) =>
            block.startAt.getTime() < occ.endAt.getTime() &&
            block.endAt.getTime() > occ.startAt.getTime(),
        )
      ) {
        reason = 'MAINTENANCE';
      } else {
        const hasActiveLock = slotStarts.some((slotStart) => {
          const lock = lockByStartMs.get(slotStart.getTime());
          if (!lock) return false;
          if (lock.bookingId !== null) return true;
          return (
            lock.holdId !== null &&
            lock.expiresAt !== null &&
            lock.expiresAt.getTime() >= now.getTime() &&
            (!customerId || lock.hold?.userId !== customerId)
          );
        });
        if (hasActiveLock) {
          reason = 'BOOKED';
        }
      }

      if (!reason) {
        const quote = calculatePrice(pricingInput, occ.startAt, occ.endAt);
        price = quote.total;
        totalAvailablePrice += quote.total;
      }

      items.push({
        date: occ.date,
        startAt: occ.startAt.toISOString(),
        endAt: occ.endAt.toISOString(),
        available: reason === null,
        reason,
        price,
      });
    }

    return { court, items, totalAvailablePrice };
  }

  async preview(customerId: string, input: RecurringPreviewInput): Promise<RecurringPreviewDto> {
    const { court, items, totalAvailablePrice } = await this.buildPreview(input, customerId);
    return {
      courtName: court.name,
      sport: court.sport,
      venueName: court.venue.name,
      venueSlug: court.venue.slug,
      items,
      totalAvailablePrice,
    };
  }

  private selectDates(
    items: RecurringPreviewItemDto[],
    skipConflicts: boolean,
    expectedDates?: string[],
    allowSelection = false,
  ) {
    const available = items.filter(
      (item) =>
        item.available && (!allowSelection || !expectedDates || expectedDates.includes(item.date)),
    );
    const skippedDates = items.filter((item) => !available.includes(item)).map((item) => item.date);

    if (
      expectedDates &&
      (expectedDates.length !== available.length ||
        available.some((item, index) => item.date !== expectedDates[index]))
    ) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'CONFLICT',
        'Các ngày đặt lịch cố định đã thay đổi. Vui lòng xem lại lịch và liên hệ chủ sân nếu đã chuyển khoản.',
      );
    }

    if (skippedDates.length > 0 && !skipConflicts) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SLOT_ALREADY_BOOKED',
        'Một số tuần bị trùng lịch hoặc không khả dụng',
        { conflictedDates: skippedDates },
      );
    }

    if (available.length === 0) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SLOT_UNAVAILABLE',
        'Không có tuần nào khả dụng để tạo lịch cố định',
      );
    }

    return { available, skippedDates };
  }

  private assertReviewedTotal(expectedTotalPrice: number | undefined, totalPrice: number) {
    if (expectedTotalPrice !== undefined && expectedTotalPrice !== totalPrice) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'CONFLICT',
        'Giá lịch cố định đã thay đổi. Vui lòng xem lại giá và liên hệ chủ sân nếu đã chuyển khoản.',
      );
    }
  }

  private async findProtectedHoldIds(
    tx: Prisma.TransactionClient,
    customerId: string,
    holdIds: readonly string[],
    now: Date,
  ): Promise<Set<string>> {
    const protectedIds = new Set<string>();
    if (holdIds.length === 0) return protectedIds;

    if (typeof this.payments.keepsHold === 'function') {
      for (const holdId of holdIds) {
        if (await this.payments.keepsHold(tx, holdId, customerId)) {
          protectedIds.add(holdId);
        }
      }
    }

    const activePayments = await tx.bookingPayment.findMany({
      where: {
        customerId,
        verificationEnabled: true,
        submittedAt: null,
        completionFailedAt: null,
        expiresAt: { gt: now },
        checkoutRequest: { not: Prisma.DbNull },
      },
      select: { quoteKey: true, checkoutRequest: true },
    });

    if (Array.isArray(activePayments)) {
      const holdIdSet = new Set(holdIds);
      for (const payment of activePayments) {
        if (payment.quoteKey.startsWith('hold:')) {
          const singleHoldId = payment.quoteKey.slice('hold:'.length);
          if (holdIdSet.has(singleHoldId)) protectedIds.add(singleHoldId);
        }
        for (const recurringHoldId of extractRecurringHoldIds(payment.checkoutRequest)) {
          if (holdIdSet.has(recurringHoldId)) protectedIds.add(recurringHoldId);
        }
      }
    }

    return protectedIds;
  }

  private async lockCourtsAndDeleteUnprotectedHolds(
    tx: Prisma.TransactionClient,
    customerId: string,
    targetCourtId: string,
    now: Date,
  ): Promise<void> {
    const previousHolds = await tx.bookingHold.findMany({
      where: { userId: customerId },
      select: { id: true, courtId: true },
    });
    const existingHolds = Array.isArray(previousHolds) ? previousHolds : [];
    const courtIds = [...new Set([targetCourtId, ...existingHolds.map((h) => h.courtId)])].sort();
    await tx.$queryRaw`SELECT id FROM "Court" WHERE id IN (${Prisma.join(courtIds)}) ORDER BY id FOR UPDATE`;

    if (existingHolds.length === 0) return;
    const protectedIds = await this.findProtectedHoldIds(
      tx,
      customerId,
      existingHolds.map((h) => h.id),
      now,
    );
    const deletableIds = existingHolds
      .map((h) => h.id)
      .filter((holdId) => !protectedIds.has(holdId));
    if (deletableIds.length > 0) {
      await tx.bookingHold.deleteMany({
        where: { id: { in: deletableIds }, userId: customerId },
      });
    }
  }

  private async createRecurringHoldsInTx(
    tx: Prisma.TransactionClient,
    customerId: string,
    court: { id: string; venueId: string },
    available: readonly RecurringPreviewItemDto[],
    now: Date,
    expiresAt: Date,
    expectedTotalPrice?: number,
  ): Promise<string[]> {
    const activeCourt = await tx.court.findUnique({
      where: { id: court.id },
      select: { isActive: true, venue: { select: { status: true } } },
    });
    if (!activeCourt?.isActive || activeCourt.venue.status !== 'ACTIVE') {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Sân đã ngừng hoạt động');
    }

    const holdIds: string[] = [];
    let total = 0;
    for (const item of available) {
      const startAt = new Date(item.startAt);
      const endAt = new Date(item.endAt);
      await this.bookingsService.assertSlotsBookable(tx, court, startAt, endAt, now);
      const slotStarts = enumerateSlotStarts(startAt, endAt);
      await this.slotLockService.purgeExpiredHoldLocks(tx, court.id, slotStarts, now);
      const quote = await this.pricingService.quote(court.id, startAt, endAt, tx);
      total += quote.total;
      const hold = await tx.bookingHold.create({
        data: { userId: customerId, courtId: court.id, startAt, endAt, expiresAt },
      });
      await tx.slotLock.createMany({
        data: slotStarts.map((slotStart) => ({
          courtId: court.id,
          startAt: slotStart,
          holdId: hold.id,
          expiresAt,
        })),
      });
      holdIds.push(hold.id);
    }
    this.assertReviewedTotal(expectedTotalPrice, total);
    return holdIds;
  }

  private async findReusableRecurringHoldIds(
    tx: Prisma.TransactionClient,
    customerId: string,
    courtId: string,
    quoteKey: string,
    amount: number,
    available: readonly RecurringPreviewItemDto[],
    now: Date,
  ): Promise<string[] | undefined> {
    const existingPayment = await tx.bookingPayment.findFirst({
      where: {
        customerId,
        quoteKey,
        amount,
        verificationEnabled: true,
        submittedAt: null,
        completionFailedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
      select: { checkoutRequest: true },
    });
    if (!existingPayment) return undefined;

    const holdIds = extractRecurringHoldIds(existingPayment.checkoutRequest);
    if (holdIds.length !== available.length) return undefined;

    const activeHolds = await tx.bookingHold.findMany({
      where: {
        id: { in: holdIds },
        userId: customerId,
        courtId,
        expiresAt: { gt: now },
      },
      select: { id: true, startAt: true, endAt: true },
    });
    if (!Array.isArray(activeHolds) || activeHolds.length !== holdIds.length) return undefined;

    const holdById = new Map(activeHolds.map((hold) => [hold.id, hold]));
    const allMatch = available.every((item, index) => {
      const hold = holdById.get(holdIds[index]);
      return (
        hold !== undefined &&
        hold.startAt.getTime() === Date.parse(item.startAt) &&
        hold.endAt.getTime() === Date.parse(item.endAt)
      );
    });
    return allMatch ? holdIds : undefined;
  }

  async payment(customerId: string, input: RecurringPaymentInput): Promise<RecurringPaymentDto> {
    const { court, items } = await this.buildPreview(input, customerId);
    const { available, skippedDates } = this.selectDates(
      items,
      input.skipConflicts,
      input.expectedDates,
      true,
    );
    const totalPrice = available.reduce((total, item) => total + (item.price ?? 0), 0);
    this.assertReviewedTotal(input.expectedTotalPrice, totalPrice);
    const transfer = await this.paymentSettings.get(court.venue.ownerId);
    const quoteKey = recurringPaymentKey(court.id, available);

    let vietQr: RecurringPaymentDto['vietQr'];
    try {
      vietQr = transfer
        ? await this.prisma.$transaction(
            async (tx) => {
              await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${customerId} FOR UPDATE`;
              const now = new Date();
              const expiresAt = new Date(
                Math.min(
                  now.getTime() + AUTOMATIC_PAYMENT_HOLD_TTL_MS,
                  Date.parse(available[0].startAt),
                ),
              );

              let holdIds: string[] | undefined;
              const isAutomaticCheckout =
                Boolean(input.contact) &&
                (await this.payments.requiresVerification(tx, court.venue.ownerId, totalPrice));

              if (isAutomaticCheckout) {
                holdIds = await this.findReusableRecurringHoldIds(
                  tx,
                  customerId,
                  court.id,
                  quoteKey,
                  totalPrice,
                  available,
                  now,
                );
                if (!holdIds) {
                  await this.lockCourtsAndDeleteUnprotectedHolds(tx, customerId, court.id, now);
                  holdIds = await this.createRecurringHoldsInTx(
                    tx,
                    customerId,
                    { id: court.id, venueId: court.venueId },
                    available,
                    now,
                    expiresAt,
                    totalPrice,
                  );
                }
              }

              return this.payments.quote(tx, {
                customerId,
                ownerId: court.venue.ownerId,
                quoteKey,
                amount: totalPrice,
                expiresAt,
                transfer,
                checkoutRequest: input.contact && {
                  kind: 'recurring',
                  input: {
                    courtId: input.courtId,
                    firstDate: input.firstDate,
                    startMinute: input.startMinute,
                    slotCount: input.slotCount,
                    weeks: input.weeks,
                    skipConflicts: input.skipConflicts,
                    ...input.contact,
                    expectedDates: available.map((item) => item.date),
                    expectedTotalPrice: totalPrice,
                    ...(holdIds ? { holdIds } : {}),
                  },
                },
              });
            },
            { timeout: 15_000 },
          )
        : undefined;
    } catch (error) {
      if (isPrismaUniqueError(error)) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'SLOT_ALREADY_BOOKED',
          'Lịch vừa thay đổi. Vui lòng kiểm tra lại các buổi còn trống.',
        );
      }
      throw error;
    }

    return {
      courtName: court.name,
      venueName: court.venue.name,
      availableDates: available.map((item) => item.date),
      skippedDates,
      totalPrice,
      transfer,
      vietQr,
    };
  }

  async holdPayment(customerId: string, input: RecurringHoldInput): Promise<RecurringHoldDto> {
    const { court, items } = await this.buildPreview(input, customerId);
    const { available, skippedDates } = this.selectDates(
      items,
      input.skipConflicts,
      input.expectedDates,
      true,
    );
    const totalAvailablePrice = available.reduce((sum, item) => sum + (item.price ?? 0), 0);
    this.assertReviewedTotal(input.expectedTotalPrice, totalAvailablePrice);
    const transfer = await this.paymentSettings.get(court.venue.ownerId);

    try {
      const { holdIds, expiresAt } = await this.prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${customerId} FOR UPDATE`;
          const now = new Date();
          await this.lockCourtsAndDeleteUnprotectedHolds(tx, customerId, court.id, now);
          const expiresAt = new Date(now.getTime() + HOLD_TTL_MINUTES * 60_000);
          const holdIds = await this.createRecurringHoldsInTx(
            tx,
            customerId,
            { id: court.id, venueId: court.venueId },
            available,
            now,
            expiresAt,
            input.expectedTotalPrice,
          );
          return { holdIds, expiresAt };
        },
        { timeout: 15_000 },
      );

      return {
        holdIds,
        expiresAt: expiresAt.toISOString(),
        courtName: court.name,
        venueName: court.venue.name,
        availableDates: available.map((item) => item.date),
        skippedDates,
        totalPrice: totalAvailablePrice,
        transfer,
      };
    } catch (error) {
      if (isPrismaUniqueError(error)) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'SLOT_ALREADY_BOOKED',
          'Lịch vừa thay đổi. Vui lòng kiểm tra lại các buổi còn trống.',
        );
      }
      throw error;
    }
  }

  async releaseHolds(customerId: string, holdIds: string[]) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${customerId} FOR UPDATE`;
      const now = new Date();
      const where = { id: { in: holdIds }, userId: customerId };
      const holds = await tx.bookingHold.findMany({ where, select: { id: true, courtId: true } });
      if (holds.length === 0) return;

      const protectedIds = await this.findProtectedHoldIds(
        tx,
        customerId,
        holds.map((hold) => hold.id),
        now,
      );
      const releasable = holds.filter((hold) => !protectedIds.has(hold.id));
      if (releasable.length === 0) return;

      const courts = [...new Set(releasable.map((hold) => hold.courtId))].sort();
      await tx.$queryRaw`SELECT id FROM "Court" WHERE id IN (${Prisma.join(courts)}) ORDER BY id FOR UPDATE`;
      await tx.bookingHold.deleteMany({
        where: { id: { in: releasable.map((hold) => hold.id) }, userId: customerId },
      });
    });
  }

  private heldOccurrences(input: CreateRecurringInput) {
    const { holdIds, expectedDates, expectedTotalPrice } = input;
    const occurrences = buildWeeklyOccurrences(
      input.firstDate,
      input.startMinute,
      input.slotCount,
      input.weeks,
    );
    const selected = occurrences.filter((item) => expectedDates?.includes(item.date));
    if (
      !holdIds?.length ||
      !expectedDates ||
      expectedTotalPrice === undefined ||
      holdIds.length !== expectedDates.length ||
      new Set(holdIds).size !== holdIds.length ||
      selected.length !== expectedDates.length ||
      selected.some((item, index) => item.date !== expectedDates[index]) ||
      (!input.skipConflicts && selected.length !== occurrences.length)
    ) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'HOLD_EXPIRED',
        'Giữ chỗ không khớp với lịch đã chọn.',
      );
    }
    return {
      available: selected.map((item, index) => ({
        date: item.date,
        startAt: item.startAt.toISOString(),
        endAt: item.endAt.toISOString(),
        holdId: holdIds[index],
      })),
      skippedDates: occurrences
        .filter((item) => !expectedDates.includes(item.date))
        .map((item) => item.date),
    };
  }

  async create(customerId: string, input: CreateRecurringInput): Promise<CreateRecurringResultDto> {
    const previewResult = input.holdIds ? undefined : await this.buildPreview(input, customerId);
    const { available: selected, skippedDates } = input.holdIds
      ? this.heldOccurrences(input)
      : this.selectDates(
          previewResult?.items ?? [],
          input.skipConflicts,
          input.expectedDates,
          Boolean(input.expectedDates),
        );

    if (input.skipConflicts && selected.length < 2) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SLOT_UNAVAILABLE',
        'Lịch cố định cần ít nhất 2 buổi khả dụng khi bỏ qua tuần trùng',
      );
    }

    const available = selected.map((item) => ({
      ...item,
      holdId: 'holdId' in item ? item.holdId : undefined,
    }));
    const selectedDates = input.expectedDates ?? available.map((item) => item.date);
    const selectedTotalPrice = input.holdIds
      ? (input.expectedTotalPrice ?? 0)
      : (previewResult?.items ?? [])
          .filter((item) => item.available && selectedDates.includes(item.date))
          .reduce((total, item) => total + (item.price ?? 0), 0);
    this.assertReviewedTotal(input.expectedTotalPrice, selectedTotalPrice);

    const { dayOfWeek } = toVnParts(vnDateMinuteToUtc(input.firstDate, 0));

    const runCreateTransaction = () =>
      this.prisma.$transaction(
        async (tx) => {
          // Lock before the series INSERT acquires FK locks, matching single booking/hold order.
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${customerId} FOR UPDATE`;
          await tx.$queryRaw`SELECT id FROM "Court" WHERE id = ${input.courtId} FOR UPDATE`;
          const now = new Date();
          const activeCourt = await tx.court.findUnique({
            where: { id: input.courtId },
            select: { isActive: true, venue: { select: { ownerId: true, status: true } } },
          });
          if (!activeCourt?.isActive || activeCourt.venue.status !== 'ACTIVE') {
            throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Sân đã ngừng hoạt động');
          }
          const requireVerification = await this.payments.requiresVerification(
            tx,
            previewResult?.court.venue.ownerId ?? activeCourt.venue.ownerId,
            selectedTotalPrice,
          );
          if (requireVerification && !input.paymentCode) {
            throw new AppException(
              HttpStatus.CONFLICT,
              'CONFLICT',
              'Vui lòng thanh toán qua mã VietQR để hoàn tất đặt lịch cố định',
            );
          }
          let isPaidSeries = false;
          if (input.paymentCode) {
            const claimResult = await this.payments.claim(
              tx,
              input.paymentCode,
              customerId,
              recurringPaymentKey(input.courtId, available),
              selectedTotalPrice,
              now,
              requireVerification,
              { ownerId: activeCourt.venue.ownerId },
            );
            isPaidSeries = Boolean(claimResult?.verifiedPaid);
          }

          if (!isPaidSeries) {
            const maxAdvanceMs = 60 * 24 * 60 * 60 * 1000;
            const firstStartAt = vnDateMinuteToUtc(input.firstDate, input.startMinute);
            if (firstStartAt.getTime() - now.getTime() > maxAdvanceMs) {
              throw new AppException(
                HttpStatus.CONFLICT,
                'SLOT_UNAVAILABLE',
                'Ngày bắt đầu lịch cố định chỉ được đặt trước tối đa 60 ngày',
              );
            }
            const [pendingBookingsCount, pendingSeriesCount] = await Promise.all([
              tx.booking.count({
                where: { customerId, status: 'PENDING', endAt: { gt: now } },
              }),
              tx.recurringSeries.count({
                where: {
                  customerId,
                  status: 'ACTIVE',
                  bookings: { some: { status: 'PENDING', endAt: { gt: now } } },
                },
              }),
            ]);
            const existingPending = Number(pendingBookingsCount) || 0;
            const existingSeries = Number(pendingSeriesCount) || 0;
            if (
              existingSeries >= 2 ||
              (available.length === 1 && existingPending >= 5) ||
              existingPending + available.length > 12
            ) {
              throw new AppException(
                HttpStatus.CONFLICT,
                'CONFLICT',
                'Bạn đã đạt giới hạn lịch chờ xác nhận. Vui lòng hoàn tất hoặc hủy bớt trước khi đặt thêm lịch cố định.',
              );
            }
          }
          const series = await tx.recurringSeries.create({
            data: {
              customerId,
              courtId: input.courtId,
              dayOfWeek,
              startMinute: input.startMinute,
              slotCount: input.slotCount,
              firstDate: input.firstDate,
              weeks: input.weeks,
              status: 'ACTIVE',
            },
          });

          const createdIds: string[] = [];
          for (const item of available) {
            const created = await this.bookingsService.createBookingInTx(
              tx,
              customerId,
              {
                courtId: input.courtId,
                startAt: item.startAt,
                endAt: item.endAt,
                ...(item.holdId ? { holdId: item.holdId } : {}),
                contactPhone: input.contactPhone,
                note: input.note,
              },
              { recurringSeriesId: series.id, now, seriesPaymentCode: input.paymentCode },
            );
            createdIds.push(created.id);
          }

          const [seriesRecord, bookingRecords] = await Promise.all([
            tx.recurringSeries.findUniqueOrThrow({
              where: { id: series.id },
              include: recurringSeriesInclude,
            }),
            tx.booking.findMany({
              where: { id: { in: createdIds } },
              include: bookingDtoInclude,
              orderBy: { startAt: 'asc' },
            }),
          ]);

          if (input.paymentCode || input.expectedTotalPrice !== undefined) {
            this.assertReviewedTotal(
              input.paymentCode ? selectedTotalPrice : input.expectedTotalPrice,
              bookingRecords.reduce((total, booking) => total + booking.totalPrice, 0),
            );
          }

          return {
            series: toRecurringSeriesDto(seriesRecord),
            created: bookingRecords.map(toBookingDto),
            skippedDates,
          };
        },
        { timeout: 15_000 },
      );

    let result: CreateRecurringResultDto | undefined;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        result = await runCreateTransaction();
        break;
      } catch (error) {
        if (isBookingCodeUniqueError(error) && attempt < 2) {
          continue;
        }
        if (isPrismaUniqueError(error)) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'SLOT_ALREADY_BOOKED',
            'Có khung giờ vừa được người khác đặt, vui lòng thử lại',
          );
        }
        throw error;
      }
    }

    if (!result) {
      throw new AppException(
        HttpStatus.INTERNAL_SERVER_ERROR,
        'INTERNAL_ERROR',
        'Không thể tạo lịch cố định, vui lòng thử lại',
      );
    }

    const payload: RecurringEventPayload = { seriesId: result.series.id };
    this.eventEmitter.emit(AppEvents.RecurringCreated, payload);

    return result;
  }

  async listMine(customerId: string): Promise<RecurringSeriesDto[]> {
    const list = await this.prisma.recurringSeries.findMany({
      where: { customerId },
      include: recurringSeriesInclude,
      orderBy: { createdAt: 'desc' },
    });
    return list.map(toRecurringSeriesDto);
  }

  async listForOwner(ownerId: string): Promise<RecurringSeriesDto[]> {
    const list = await this.prisma.recurringSeries.findMany({
      where: { court: { venue: { ownerId } } },
      include: recurringSeriesInclude,
      orderBy: { createdAt: 'desc' },
    });
    return list.map(toRecurringSeriesDto);
  }

  async cancelSeries(seriesId: string, user: AuthUser): Promise<CancelRecurringResultDto> {
    const now = new Date();
    const result = await this.prisma.$transaction(
      async (tx) => {
        const existing = await tx.recurringSeries.findUnique({
          where: { id: seriesId },
          include: {
            bookings: {
              include: {
                payment: { select: { paidAt: true } },
                court: { include: { venue: { select: { cancelBeforeHours: true } } } },
              },
              orderBy: { startAt: 'asc' },
            },
          },
        });

        if (!existing) {
          throw new AppException(
            HttpStatus.NOT_FOUND,
            'NOT_FOUND',
            'Chuỗi lịch cố định không tồn tại',
          );
        }
        if (existing.customerId !== user.id) {
          throw new AppException(
            HttpStatus.FORBIDDEN,
            'FORBIDDEN',
            'Bạn không có quyền hủy chuỗi lịch này',
          );
        }

        let cancelledCount = 0;
        let skippedCount = 0;

        for (const b of existing.bookings) {
          if (b.status !== 'PENDING' && b.status !== 'CONFIRMED') {
            continue;
          }
          const decision = evaluateCancellation({
            status: b.status,
            startAt: b.startAt,
            now,
            cancelBeforeHours: b.cancelBeforeHours ?? b.court.venue.cancelBeforeHours,
            actor: 'CUSTOMER',
            isPaid: b.payment?.paidAt != null,
          });
          if (!decision.allowed) {
            skippedCount += 1;
            continue;
          }
          try {
            await this.bookingLifecycleService.transitionInTx(
              tx,
              b.id,
              'CANCELLED',
              'CUSTOMER',
              user,
              { now, reason: 'Hủy chuỗi lịch cố định' },
            );
            cancelledCount += 1;
          } catch (error) {
            const code = getAppExceptionCode(error);
            if (code === 'INVALID_STATUS_TRANSITION' || code === 'CANCELLATION_NOT_ALLOWED') {
              skippedCount += 1;
              continue;
            }
            throw error;
          }
        }

        const remainingActiveCount = await tx.booking.count({
          where: {
            recurringSeriesId: seriesId,
            status: { in: ['PENDING', 'CONFIRMED'] },
            endAt: { gt: now },
          },
        });

        const updated =
          remainingActiveCount === 0
            ? await tx.recurringSeries.update({
                where: { id: seriesId },
                data: { status: 'CANCELLED' },
                include: recurringSeriesInclude,
              })
            : await tx.recurringSeries.findUniqueOrThrow({
                where: { id: seriesId },
                include: recurringSeriesInclude,
              });

        return {
          series: toRecurringSeriesDto(updated),
          cancelledCount,
          skippedCount,
        };
      },
      { timeout: 15_000 },
    );

    if (result.cancelledCount > 0) {
      this.eventEmitter.emit(AppEvents.RecurringCancelled, {
        seriesId,
        count: result.cancelledCount,
      } satisfies RecurringEventPayload);
    }
    return result;
  }

  async confirmSeries(seriesId: string, user: AuthUser): Promise<ConfirmRecurringResultDto> {
    const now = new Date();
    const result = await this.prisma.$transaction(
      async (tx) => {
        const existing = await tx.recurringSeries.findUnique({
          where: { id: seriesId },
          include: {
            court: { include: { venue: { select: { ownerId: true } } } },
            bookings: { orderBy: { startAt: 'asc' } },
          },
        });

        if (!existing) {
          throw new AppException(
            HttpStatus.NOT_FOUND,
            'NOT_FOUND',
            'Chuỗi lịch cố định không tồn tại',
          );
        }
        if (existing.court.venue.ownerId !== user.id) {
          throw new AppException(
            HttpStatus.FORBIDDEN,
            'FORBIDDEN',
            'Bạn không có quyền xác nhận chuỗi lịch của sân này',
          );
        }
        if (existing.status !== 'ACTIVE') {
          throw new AppException(
            HttpStatus.CONFLICT,
            'INVALID_STATUS_TRANSITION',
            'Chuỗi lịch cố định đã bị hủy, không thể xác nhận',
          );
        }

        let confirmedCount = 0;
        for (const b of existing.bookings) {
          if (b.status === 'PENDING' && b.startAt.getTime() > now.getTime()) {
            try {
              await this.bookingLifecycleService.transitionInTx(
                tx,
                b.id,
                'CONFIRMED',
                'OWNER',
                user,
                { now },
              );
              confirmedCount += 1;
            } catch (error) {
              if (getAppExceptionCode(error) === 'INVALID_STATUS_TRANSITION') {
                continue;
              }
              throw error;
            }
          }
        }

        const refreshed = await tx.recurringSeries.findUniqueOrThrow({
          where: { id: seriesId },
          include: recurringSeriesInclude,
        });

        return {
          series: toRecurringSeriesDto(refreshed),
          confirmedCount,
        };
      },
      { timeout: 15_000 },
    );

    if (result.confirmedCount > 0) {
      this.eventEmitter.emit(AppEvents.RecurringConfirmed, {
        seriesId,
        count: result.confirmedCount,
      } satisfies RecurringEventPayload);
    }
    return result;
  }

  async rejectSeries(
    seriesId: string,
    user: AuthUser,
    reason: string,
  ): Promise<RejectRecurringResultDto> {
    const now = new Date();
    const result = await this.prisma.$transaction(
      async (tx) => {
        const existing = await tx.recurringSeries.findUnique({
          where: { id: seriesId },
          include: {
            court: { include: { venue: { select: { ownerId: true } } } },
            bookings: { orderBy: { startAt: 'asc' } },
          },
        });

        if (!existing) {
          throw new AppException(
            HttpStatus.NOT_FOUND,
            'NOT_FOUND',
            'Chuỗi lịch cố định không tồn tại',
          );
        }
        if (existing.court.venue.ownerId !== user.id) {
          throw new AppException(
            HttpStatus.FORBIDDEN,
            'FORBIDDEN',
            'Bạn không có quyền từ chối chuỗi lịch của sân này',
          );
        }

        let rejectedCount = 0;
        for (const b of existing.bookings) {
          if (b.status !== 'PENDING') continue;
          try {
            await this.bookingLifecycleService.transitionInTx(tx, b.id, 'REJECTED', 'OWNER', user, {
              now,
              reason,
            });
            rejectedCount += 1;
          } catch (error) {
            if (getAppExceptionCode(error) === 'INVALID_STATUS_TRANSITION') {
              continue;
            }
            throw error;
          }
        }

        const remainingActiveCount = await tx.booking.count({
          where: {
            recurringSeriesId: seriesId,
            status: { in: ['PENDING', 'CONFIRMED'] },
            endAt: { gt: now },
          },
        });

        const refreshed =
          remainingActiveCount === 0
            ? await tx.recurringSeries.update({
                where: { id: seriesId },
                data: { status: 'CANCELLED' },
                include: recurringSeriesInclude,
              })
            : await tx.recurringSeries.findUniqueOrThrow({
                where: { id: seriesId },
                include: recurringSeriesInclude,
              });

        return {
          series: toRecurringSeriesDto(refreshed),
          rejectedCount,
        };
      },
      { timeout: 15_000 },
    );

    if (result.rejectedCount > 0) {
      this.eventEmitter.emit(AppEvents.RecurringCancelled, {
        seriesId,
        count: result.rejectedCount,
      } satisfies RecurringEventPayload);
    }
    return result;
  }
}
