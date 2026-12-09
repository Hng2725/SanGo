import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  enumerateSlotStarts,
  toVnParts,
  addDaysToDateStr,
  type AuthUser,
  type BookingDto,
  type CreateBookingInput,
  type CreateWalkInBookingInput,
  type RescheduleBookingInput,
} from '@sango/shared';
import { AppException } from '../../common/exceptions/app.exception';
import { isPrismaUniqueError } from '../../common/utils/prisma-errors';
import { PrismaService } from '../../prisma/prisma.service';
import { PricingService } from '../pricing/pricing.service';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { PaymentsService } from '../payments/payments.service';
import { generateDaySlots, type OpeningHourLike } from '../availability/slot-generator';
import { SlotLockService } from './slot-lock.service';
import { generateBookingCode } from './booking-code';
import { bookingDtoInclude, toBookingDto } from './bookings.mapper';
import { AppEvents, type BookingEventPayload } from '../../common/events/app-events';

const MAX_CONCURRENT_PENDING_BOOKINGS = 5;
const MAX_ADVANCE_BOOKING_DAYS = 60;
const MAX_CODE_COLLISION_RETRIES = 3;

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly slotLockService: SlotLockService,
    private readonly pricingService: PricingService,
    private readonly maintenanceService: MaintenanceService,
    private readonly eventEmitter: EventEmitter2,
    private readonly payments: PaymentsService,
  ) {}

  /**
   * Kiểm tra khung giờ có hợp lệ: thuộc giờ mở cửa, chưa qua, không chồng bảo trì.
   * Public – Dương dùng cho lịch cố định.
   */
  async assertSlotsBookable(
    txOrPrisma: Prisma.TransactionClient,
    court: { id: string; venueId: string },
    startAt: Date,
    endAt: Date,
    now: Date,
  ): Promise<void> {
    // Serialize reservations with maintenance on the same court. Write callers use a transaction.
    await txOrPrisma.$queryRaw`SELECT id FROM "Court" WHERE id = ${court.id} FOR UPDATE`;
    const activeCourt = await txOrPrisma.court.findUnique({
      where: { id: court.id },
      include: {
        venue: {
          select: {
            status: true,
            owner: { select: { status: true, ownerStatus: true } },
          },
        },
      },
    });
    if (
      !activeCourt?.isActive ||
      activeCourt.venue.status !== 'ACTIVE' ||
      activeCourt.venue.owner.status !== 'ACTIVE' ||
      activeCourt.venue.owner.ownerStatus !== 'APPROVED'
    ) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Sân không còn hoạt động');
    }
    // 1. Kiểm tra startAt > now
    if (startAt.getTime() <= now.getTime()) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SLOT_UNAVAILABLE',
        'Không thể đặt khung giờ đã qua',
      );
    }

    // 2. Kiểm tra thuộc giờ mở cửa
    const openingHours = await txOrPrisma.openingHour.findMany({
      where: { venue: { id: court.venueId } },
    });

    const slotStarts = enumerateSlotStarts(startAt, endAt);
    if (!this.isWithinOpeningHours(slotStarts, openingHours)) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SLOT_UNAVAILABLE',
        'Các khung giờ phải thuộc cùng một ngày hoạt động trong giờ mở cửa',
      );
    }

    // 3. Kiểm tra không chồng bảo trì
    const overlapping = await this.maintenanceService.findOverlapping(
      [court.id],
      startAt,
      endAt,
      txOrPrisma,
    );
    if (overlapping.length > 0) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SLOT_UNAVAILABLE',
        'Khung giờ trùng với lịch bảo trì',
      );
    }
  }

  /**
   * Kiểm tra 1 slot có nằm trong giờ mở cửa (kể cả ca qua đêm ngày trước).
   */
  private isWithinOpeningHours(
    slotStarts: readonly Date[],
    openingHours: readonly OpeningHourLike[],
  ): boolean {
    if (!slotStarts.length) return false;
    const { dateStr } = toVnParts(slotStarts[0]);

    // Kiểm tra ngày hoạt động chính
    const slotsToday = generateDaySlots(openingHours, dateStr);
    if (
      slotStarts.every((start) =>
        slotsToday.some((slot) => slot.startAt.getTime() === start.getTime()),
      )
    ) {
      return true;
    }

    // Kiểm tra ca qua đêm của ngày trước
    const prevDateStr = addDaysToDateStr(dateStr, -1);
    const slotsPrev = generateDaySlots(openingHours, prevDateStr);
    if (
      slotStarts.every((start) =>
        slotsPrev.some((slot) => slot.startAt.getTime() === start.getTime()),
      )
    ) {
      return true;
    }

    return false;
  }

  /**
   * Tạo booking bên trong transaction (Dương dùng cho lịch cố định).
   * KHÔNG emit event.
   */
  async createBookingInTx(
    tx: Prisma.TransactionClient,
    customerId: string,
    input: CreateBookingInput,
    opts?: { recurringSeriesId?: string; now?: Date; seriesPaymentCode?: string },
  ): Promise<{ id: string }> {
    const startAt = new Date(input.startAt);
    const endAt = new Date(input.endAt);

    // Keep the same customer -> court -> hold/slot lock order as hold replacement.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${customerId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "Court" WHERE id = ${input.courtId} FOR UPDATE`;
    const now = opts?.now ?? new Date();

    // 1. Kiểm tra court, venue và chủ sân active/approved
    const court = await tx.court.findUnique({
      where: { id: input.courtId },
      include: {
        venue: {
          select: {
            id: true,
            status: true,
            ownerId: true,
            cancelBeforeHours: true,
            owner: { select: { status: true, ownerStatus: true } },
          },
        },
      },
    });

    if (!court || !court.isActive) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'Sân con không tồn tại hoặc đã ngừng hoạt động',
      );
    }
    if (
      court.venue.status !== 'ACTIVE' ||
      court.venue.owner.status !== 'ACTIVE' ||
      court.venue.owner.ownerStatus !== 'APPROVED'
    ) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Cụm sân không hoạt động');
    }

    // 2. assertSlotsBookable
    await this.assertSlotsBookable(
      tx,
      { id: court.id, venueId: court.venueId },
      startAt,
      endAt,
      now,
    );

    // 3. Tính giá & xác thực thanh toán (nếu có)
    const slotStarts = enumerateSlotStarts(startAt, endAt);
    const quote = await this.pricingService.quote(input.courtId, startAt, endAt, tx);
    if (input.expectedTotalPrice !== undefined && input.expectedTotalPrice !== quote.total) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'CONFLICT',
        'Giá đặt sân đã thay đổi. Vui lòng xem lại giá và liên hệ chủ sân nếu đã chuyển khoản.',
      );
    }

    const requireVerification =
      !opts?.seriesPaymentCode &&
      (await this.payments.requiresVerification(tx, court.venue.ownerId, quote.total));
    if (requireVerification && !input.paymentCode) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'CONFLICT',
        'Vui lòng thanh toán qua mã VietQR để hoàn tất đặt sân',
      );
    }

    let isPaidBooking = false;
    if (input.paymentCode) {
      if (!input.holdId) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'HOLD_EXPIRED',
          'Mã chuyển khoản cần giữ chỗ hợp lệ',
        );
      }
      const claimResult = await this.payments.claim(
        tx,
        input.paymentCode,
        customerId,
        `hold:${input.holdId}`,
        quote.total,
        now,
        requireVerification,
        {
          ownerId: court.venue.ownerId,
          courtId: input.courtId,
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
        },
      );
      isPaidBooking = Boolean(claimResult?.verifiedPaid);
    } else if (opts?.seriesPaymentCode) {
      isPaidBooking = Boolean(await this.payments.isPaid?.(tx, opts.seriesPaymentCode, customerId));
    }

    // 4. Chống spam đặt lịch cho đơn thường chưa thanh toán tự động
    if (!opts?.recurringSeriesId && !isPaidBooking) {
      const maxAdvanceMs = MAX_ADVANCE_BOOKING_DAYS * 24 * 60 * 60 * 1000;
      if (startAt.getTime() - now.getTime() > maxAdvanceMs) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'SLOT_UNAVAILABLE',
          `Chỉ được đặt sân trước tối đa ${MAX_ADVANCE_BOOKING_DAYS} ngày`,
        );
      }
      const pendingCount = await tx.booking.count({
        where: {
          customerId,
          status: 'PENDING',
          endAt: { gt: now },
        },
      });
      if (pendingCount >= MAX_CONCURRENT_PENDING_BOOKINGS) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'CONFLICT',
          `Bạn đã có ${MAX_CONCURRENT_PENDING_BOOKINGS} đơn đang chờ xác nhận. Vui lòng hoàn tất hoặc hủy bớt trước khi đặt thêm.`,
        );
      }
    }

    // 5. Xử lý hold (cho phép fallback mượt nếu đã thanh toán nhưng hold hết hạn/bị dọn do độ trễ webhook)
    let hold: {
      id: string;
      userId: string;
      courtId: string;
      startAt: Date;
      endAt: Date;
      expiresAt: Date;
    } | null = null;
    let canConvertHold = false;

    if (input.holdId) {
      hold = await tx.bookingHold.findUnique({ where: { id: input.holdId } });
      if (!isPaidBooking) {
        if (!hold) {
          throw new AppException(HttpStatus.CONFLICT, 'HOLD_EXPIRED', 'Giữ chỗ không tồn tại');
        }
        if (hold.userId !== customerId) {
          throw new AppException(HttpStatus.CONFLICT, 'HOLD_EXPIRED', 'Giữ chỗ không thuộc về bạn');
        }
        if (hold.expiresAt.getTime() <= now.getTime()) {
          throw new AppException(HttpStatus.CONFLICT, 'HOLD_EXPIRED', 'Giữ chỗ đã hết hạn');
        }
        if (
          hold.courtId !== input.courtId ||
          hold.startAt.getTime() !== startAt.getTime() ||
          hold.endAt.getTime() !== endAt.getTime()
        ) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'HOLD_EXPIRED',
            'Giữ chỗ không khớp với đơn đặt',
          );
        }
        canConvertHold = true;
      } else if (hold) {
        if (hold.userId !== customerId) {
          throw new AppException(HttpStatus.CONFLICT, 'HOLD_EXPIRED', 'Giữ chỗ không thuộc về bạn');
        }
        const matchesHold =
          hold.courtId === input.courtId &&
          hold.startAt.getTime() === startAt.getTime() &&
          hold.endAt.getTime() === endAt.getTime();
        if (!matchesHold) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'HOLD_EXPIRED',
            'Giữ chỗ không khớp với đơn đặt',
          );
        }
        if (hold.expiresAt.getTime() > now.getTime()) {
          canConvertHold = true;
        }
      }
    }

    // 6. Tạo booking (tự động CONFIRMED khi đã xác nhận thanh toán)
    const code = generateBookingCode(now);
    const booking = await tx.booking.create({
      data: {
        code,
        customerId,
        courtId: input.courtId,
        startAt,
        endAt,
        totalPrice: quote.total,
        priceBreakdown: quote.breakdown as unknown as Prisma.InputJsonValue,
        status: isPaidBooking ? 'CONFIRMED' : 'PENDING',
        confirmedAt: isPaidBooking ? now : null,
        cancelBeforeHours: court.venue.cancelBeforeHours,
        sportSnapshot: court.sport,
        contactPhone: input.contactPhone,
        note: input.note,
        recurringSeriesId: opts?.recurringSeriesId,
        paymentCode: input.paymentCode ?? opts?.seriesPaymentCode,
      },
    });

    // 7. Tạo/chuyển SlotLock
    if (input.holdId && canConvertHold) {
      const converted = await tx.slotLock.updateMany({
        where: {
          holdId: input.holdId,
          courtId: input.courtId,
          startAt: { in: slotStarts },
          expiresAt: { gt: now },
        },
        data: {
          bookingId: booking.id,
          holdId: null,
          expiresAt: null,
        },
      });
      if (converted.count === slotStarts.length) {
        await tx.bookingHold.delete({ where: { id: input.holdId } });
      } else if (isPaidBooking) {
        // Fallback: xóa hold cũ rồi chiếm trực tiếp khung nếu còn trống
        await tx.bookingHold.delete({ where: { id: input.holdId } });
        await this.slotLockService.purgeExpiredHoldLocks(tx, input.courtId, slotStarts, now);
        await this.slotLockService.lockForBooking(tx, {
          courtId: input.courtId,
          startAt,
          endAt,
          bookingId: booking.id,
        });
      } else {
        throw new AppException(
          HttpStatus.CONFLICT,
          'HOLD_EXPIRED',
          'Giữ chỗ không còn đủ khung giờ. Vui lòng chọn lại.',
        );
      }
    } else {
      if (hold && hold.userId === customerId) {
        await tx.bookingHold.delete({ where: { id: hold.id } });
      }
      await this.slotLockService.purgeExpiredHoldLocks(tx, input.courtId, slotStarts, now);
      await this.slotLockService.lockForBooking(tx, {
        courtId: input.courtId,
        startAt,
        endAt,
        bookingId: booking.id,
      });
    }

    return { id: booking.id };
  }

  private async runWithCodeCollisionRetry<T>(
    operation: () => Promise<T>,
    conflictDetails?: Record<string, unknown>,
  ): Promise<T> {
    for (let attempt = 0; attempt <= MAX_CODE_COLLISION_RETRIES; attempt++) {
      try {
        return await operation();
      } catch (error) {
        if (!isPrismaUniqueError(error)) throw error;
        const meta = error.meta as { target?: string[] } | undefined;
        if (meta?.target?.includes('code')) {
          if (attempt < MAX_CODE_COLLISION_RETRIES) continue;
          throw new AppException(
            HttpStatus.CONFLICT,
            'CONFLICT',
            'Không thể tạo mã đơn đặt sân. Vui lòng thử lại.',
          );
        }
        throw new AppException(
          HttpStatus.CONFLICT,
          'SLOT_ALREADY_BOOKED',
          'Khung giờ bạn chọn vừa có người đặt. Vui lòng chọn khung khác.',
          conflictDetails,
        );
      }
    }
    throw new AppException(
      HttpStatus.CONFLICT,
      'CONFLICT',
      'Không thể tạo mã đơn đặt sân. Vui lòng thử lại.',
    );
  }

  /**
   * Tạo booking: chạy transaction, bắt P2002 (retry code tối đa 3 lần), emit event, trả BookingDto.
   */
  async createBooking(customerId: string, input: CreateBookingInput): Promise<BookingDto> {
    const bookingId = await this.runWithCodeCollisionRetry(
      () =>
        this.prisma.$transaction(
          async (tx) => {
            const result = await this.createBookingInTx(tx, customerId, input);
            return result.id;
          },
          { timeout: 10_000 },
        ),
      { courtId: input.courtId, startAt: input.startAt, endAt: input.endAt },
    );

    this.eventEmitter.emit(AppEvents.BookingCreated, {
      bookingId,
    } satisfies BookingEventPayload);

    const booking = await this.prisma.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: bookingDtoInclude,
    });

    return toBookingDto(booking);
  }

  /**
   * Chủ sân tạo đơn đặt trực tiếp (walk-in) cho khách vãng lai.
   */
  async createWalkInBooking(ownerId: string, input: CreateWalkInBookingInput): Promise<BookingDto> {
    const startAt = new Date(input.startAt);
    const endAt = new Date(input.endAt);
    const slotStarts = enumerateSlotStarts(startAt, endAt);

    const bookingId = await this.runWithCodeCollisionRetry(
      () =>
        this.prisma.$transaction(
          async (tx) => {
            await tx.$queryRaw`SELECT id FROM "Court" WHERE id = ${input.courtId} FOR UPDATE`;
            const now = new Date();
            const court = await tx.court.findUnique({
              where: { id: input.courtId },
              include: {
                venue: {
                  select: {
                    id: true,
                    status: true,
                    ownerId: true,
                    cancelBeforeHours: true,
                    owner: { select: { status: true, ownerStatus: true } },
                  },
                },
              },
            });
            if (!court) {
              throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Sân con không tồn tại');
            }
            if (court.venue.ownerId !== ownerId) {
              throw new AppException(
                HttpStatus.FORBIDDEN,
                'FORBIDDEN',
                'Bạn không có quyền tạo đơn cho sân này',
              );
            }
            if (
              !court.isActive ||
              court.venue.status !== 'ACTIVE' ||
              court.venue.owner.status !== 'ACTIVE' ||
              court.venue.owner.ownerStatus !== 'APPROVED'
            ) {
              throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Sân không còn hoạt động');
            }

            await this.assertSlotsBookable(
              tx,
              { id: court.id, venueId: court.venueId },
              startAt,
              endAt,
              now,
            );

            const quote = await this.pricingService.quote(input.courtId, startAt, endAt, tx);
            await this.slotLockService.purgeExpiredHoldLocks(tx, input.courtId, slotStarts, now);

            const booking = await tx.booking.create({
              data: {
                code: generateBookingCode(now),
                customerId: ownerId,
                courtId: input.courtId,
                startAt,
                endAt,
                totalPrice: quote.total,
                priceBreakdown: quote.breakdown as unknown as Prisma.InputJsonValue,
                status: 'CONFIRMED',
                confirmedAt: now,
                cancelBeforeHours: court.venue.cancelBeforeHours,
                sportSnapshot: court.sport,
                isWalkIn: true,
                walkInCustomerName: input.customerName,
                contactPhone: input.contactPhone,
                note: input.note,
              },
            });

            await this.slotLockService.lockForBooking(tx, {
              courtId: input.courtId,
              startAt,
              endAt,
              bookingId: booking.id,
            });

            return booking.id;
          },
          { timeout: 10_000 },
        ),
      { courtId: input.courtId, startAt: input.startAt, endAt: input.endAt },
    );

    const booking = await this.prisma.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: bookingDtoInclude,
    });

    return toBookingDto(booking);
  }

  /**
   * Đổi lịch đơn đặt sân (CUSTOMER sở hữu đơn, OWNER sở hữu sân, hoặc ADMIN).
   * Đổi SlotLock nguyên tử trong transaction, giữ nguyên paymentCode.
   */
  async rescheduleBooking(
    bookingId: string,
    actor: AuthUser,
    input: RescheduleBookingInput,
  ): Promise<BookingDto> {
    const newStartAt = new Date(input.startAt);
    const newEndAt = new Date(input.endAt);
    const newSlotStarts = enumerateSlotStarts(newStartAt, newEndAt);

    try {
      await this.prisma.$transaction(
        async (tx) => {
          const initial = await tx.booking.findUnique({
            where: { id: bookingId },
            select: { id: true, courtId: true },
          });
          if (!initial) {
            throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Đơn đặt sân không tồn tại');
          }

          const targetCourtId = input.courtId ?? initial.courtId;
          const courtIds = [...new Set([initial.courtId, targetCourtId])].sort();
          await tx.$queryRaw`SELECT id FROM "Court" WHERE id IN (${Prisma.join(courtIds)}) ORDER BY id FOR UPDATE`;
          await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId} FOR UPDATE`;

          const now = new Date();
          const booking = await tx.booking.findUnique({
            where: { id: bookingId },
            include: {
              payment: { select: { paidAt: true } },
              court: {
                select: {
                  id: true,
                  venueId: true,
                  sport: true,
                  venue: { select: { ownerId: true } },
                },
              },
            },
          });
          if (!booking) {
            throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Đơn đặt sân không tồn tại');
          }

          if (actor.role === 'CUSTOMER' && booking.customerId !== actor.id) {
            throw new AppException(
              HttpStatus.FORBIDDEN,
              'FORBIDDEN',
              'Bạn không có quyền đổi lịch đơn đặt này',
            );
          }
          if (actor.role === 'OWNER' && booking.court.venue.ownerId !== actor.id) {
            throw new AppException(
              HttpStatus.FORBIDDEN,
              'FORBIDDEN',
              'Bạn không có quyền đổi lịch đơn của cụm sân khác',
            );
          }

          if (booking.status !== 'PENDING' && booking.status !== 'CONFIRMED') {
            throw new AppException(
              HttpStatus.CONFLICT,
              'INVALID_STATUS_TRANSITION',
              'Chỉ có thể đổi lịch cho đơn đang chờ xác nhận hoặc đã xác nhận',
            );
          }
          if (booking.startAt.getTime() <= now.getTime()) {
            throw new AppException(
              HttpStatus.CONFLICT,
              'CONFLICT',
              'Không thể đổi lịch cho đơn đã bắt đầu hoặc đã qua',
            );
          }

          if (
            targetCourtId === booking.courtId &&
            newStartAt.getTime() === booking.startAt.getTime() &&
            newEndAt.getTime() === booking.endAt.getTime()
          ) {
            throw new AppException(
              HttpStatus.BAD_REQUEST,
              'VALIDATION_ERROR',
              'Khung giờ mới trùng với lịch hiện tại',
            );
          }

          const isPaidOrConfirmed =
            booking.status === 'CONFIRMED' ||
            booking.payment?.paidAt != null ||
            booking.paymentCode != null;

          if (actor.role === 'CUSTOMER') {
            if (booking.recurringSeriesId) {
              throw new AppException(
                HttpStatus.CONFLICT,
                'CONFLICT',
                'Không thể tự đổi giờ cho từng buổi trong chuỗi lịch cố định. Vui lòng liên hệ chủ sân hoặc hủy chuỗi.',
              );
            }

            const maxAdvanceMs = MAX_ADVANCE_BOOKING_DAYS * 24 * 60 * 60 * 1000;
            if (newStartAt.getTime() - now.getTime() > maxAdvanceMs) {
              throw new AppException(
                HttpStatus.CONFLICT,
                'SLOT_UNAVAILABLE',
                `Chỉ được đổi sang khung giờ trong vòng tối đa ${MAX_ADVANCE_BOOKING_DAYS} ngày tới`,
              );
            }

            if (isPaidOrConfirmed) {
              const deadlineMs = booking.startAt.getTime() - booking.cancelBeforeHours * 3_600_000;
              if (now.getTime() > deadlineMs) {
                throw new AppException(
                  HttpStatus.CONFLICT,
                  'CANCELLATION_NOT_ALLOWED',
                  `Đã quá hạn tự đổi lịch (trước giờ chơi ${booking.cancelBeforeHours} giờ). Vui lòng liên hệ chủ sân để được hỗ trợ.`,
                );
              }
            }
          }

          const targetCourt = await tx.court.findUnique({
            where: { id: targetCourtId },
            include: {
              venue: {
                select: {
                  id: true,
                  status: true,
                  ownerId: true,
                  owner: { select: { status: true, ownerStatus: true } },
                },
              },
            },
          });
          if (!targetCourt) {
            throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Sân đích không tồn tại');
          }
          if (targetCourt.venueId !== booking.court.venueId) {
            throw new AppException(
              HttpStatus.FORBIDDEN,
              'FORBIDDEN',
              'Chỉ có thể đổi sang sân khác trong cùng cụm sân',
            );
          }

          await this.assertSlotsBookable(
            tx,
            { id: targetCourt.id, venueId: targetCourt.venueId },
            newStartAt,
            newEndAt,
            now,
          );

          const quote = await this.pricingService.quote(targetCourt.id, newStartAt, newEndAt, tx);

          if (
            actor.role === 'CUSTOMER' &&
            isPaidOrConfirmed &&
            quote.total !== booking.totalPrice
          ) {
            const diff = quote.total - booking.totalPrice;
            const formattedDiff = `${Math.abs(diff).toLocaleString('vi-VN')}đ`;
            const direction = diff > 0 ? `cao hơn ${formattedDiff}` : `thấp hơn ${formattedDiff}`;
            throw new AppException(
              HttpStatus.CONFLICT,
              'CONFLICT',
              `Không thể tự đổi sang khung giờ chênh lệch giá (${direction}) cho đơn đã xác nhận/đã thanh toán. Vui lòng chọn khung cùng mức giá, hoặc hủy đơn và đặt lại.`,
              { currentTotalPrice: booking.totalPrice, newTotalPrice: quote.total, diff },
            );
          }

          // Kiểm tra trùng slot của người khác / hold còn hạn trước khi nhả lock cũ
          const conflictingLock = await tx.slotLock.findFirst({
            where: {
              courtId: targetCourt.id,
              startAt: { in: newSlotStarts },
              OR: [
                {
                  bookingId: { not: null },
                  NOT: { bookingId: booking.id },
                },
                {
                  bookingId: null,
                  expiresAt: { gt: now },
                },
              ],
            },
            select: { id: true, startAt: true },
          });
          if (conflictingLock) {
            throw new AppException(
              HttpStatus.CONFLICT,
              'SLOT_ALREADY_BOOKED',
              'Khung giờ mới đã có người đặt hoặc giữ chỗ. Vui lòng chọn khung khác.',
              { courtId: targetCourt.id, startAt: input.startAt, endAt: input.endAt },
            );
          }

          // Swap SlotLocks atomically (rollback restores old locks if new slots collide)
          await this.slotLockService.releaseBooking(tx, booking.id);
          await this.slotLockService.purgeExpiredHoldLocks(tx, targetCourt.id, newSlotStarts, now);
          await this.slotLockService.lockForBooking(tx, {
            courtId: targetCourt.id,
            startAt: newStartAt,
            endAt: newEndAt,
            bookingId: booking.id,
          });

          const updatedBooking = await tx.booking.updateMany({
            where: { id: booking.id, status: booking.status },
            data: {
              courtId: targetCourt.id,
              startAt: newStartAt,
              endAt: newEndAt,
              totalPrice: quote.total,
              priceBreakdown: quote.breakdown as unknown as Prisma.InputJsonValue,
              sportSnapshot: targetCourt.sport,
            },
          });
          if (updatedBooking.count !== 1) {
            throw new AppException(
              HttpStatus.CONFLICT,
              'INVALID_STATUS_TRANSITION',
              'Trạng thái đơn vừa được thay đổi, vui lòng tải lại',
            );
          }
        },
        { timeout: 10_000 },
      );
    } catch (error) {
      if (isPrismaUniqueError(error)) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'SLOT_ALREADY_BOOKED',
          'Khung giờ mới đã có người đặt hoặc giữ chỗ. Vui lòng chọn khung khác.',
          { courtId: input.courtId, startAt: input.startAt, endAt: input.endAt },
        );
      }
      throw error;
    }

    const updated = await this.prisma.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: bookingDtoInclude,
    });
    return toBookingDto(updated);
  }
}
