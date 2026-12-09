import { HttpStatus, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import {
  InvalidTransitionError,
  assertTransition,
  vnDateMinuteToUtc,
  type AuthUser,
  type BookingActor,
  type BookingDetailDto,
  type BookingListItemDto,
  type BookingStatus,
  type MarkRefundCompletedInput,
  type MyBookingsQuery,
  type OwnerBookingsQuery,
  type OwnerBookingGroupDto,
  type Paginated,
} from '@sango/shared';
import { AppEvents, type BookingEventPayload } from '../../common/events/app-events';
import { AppException } from '../../common/exceptions/app.exception';
import { paginate, toSkipTake } from '../../common/utils/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { SlotLockService } from '../bookings/slot-lock.service';
import { evaluateCancellation } from './cancellation-policy';
import {
  bookingLifecycleInclude,
  resolveBookingCancelBeforeHours,
  toBookingDetailDto,
  toBookingListItemDto,
} from './booking-lifecycle.mapper';

interface GroupedBookingPageRow {
  recurringSeriesId: string | null;
  singleId: string | null;
  totalGroups: number;
}

export interface TransitionExtra {
  reason?: string;
  now?: Date;
}

const TRANSITION_EVENT_MAP: Partial<Record<BookingStatus, string>> = {
  CONFIRMED: AppEvents.BookingConfirmed,
  REJECTED: AppEvents.BookingRejected,
  CANCELLED: AppEvents.BookingCancelled,
  COMPLETED: AppEvents.BookingCompleted,
};

@Injectable()
export class BookingLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly slotLockService: SlotLockService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async transition(
    bookingId: string,
    to: BookingStatus,
    actor: BookingActor,
    user?: AuthUser,
    extra?: TransitionExtra,
  ): Promise<BookingDetailDto> {
    const now = extra?.now ?? new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      return this.transitionInTx(tx, bookingId, to, actor, user, { ...extra, now });
    });

    const eventName = TRANSITION_EVENT_MAP[to];
    if (eventName) {
      const payload: BookingEventPayload = { bookingId };
      this.eventEmitter.emit(eventName, payload);
    }

    return updated;
  }

  async transitionInTx(
    tx: Prisma.TransactionClient,
    bookingId: string,
    to: BookingStatus,
    actor: BookingActor,
    user?: AuthUser,
    extra?: TransitionExtra,
  ): Promise<BookingDetailDto> {
    const now = extra?.now ?? new Date();

    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      include: bookingLifecycleInclude,
    });

    if (!booking) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Đơn đặt sân không tồn tại');
    }

    // Kiểm tra quyền sở hữu ở tầng dữ liệu
    if (actor === 'CUSTOMER' && booking.customerId !== user?.id) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Bạn không có quyền thao tác trên đơn đặt này',
      );
    }
    if (actor === 'OWNER' && booking.court.venue.ownerId !== user?.id) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Bạn không có quyền quản lý đơn đặt của sân này',
      );
    }

    // Kiểm tra máy trạng thái
    try {
      assertTransition(booking.status, to, actor);
    } catch (error) {
      if (error instanceof InvalidTransitionError) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'INVALID_STATUS_TRANSITION',
          `Không thể chuyển trạng thái đơn từ ${booking.status} sang ${to}`,
        );
      }
      throw error;
    }

    // Kiểm tra điều kiện thời gian và chính sách hủy
    if (to === 'CONFIRMED') {
      if (!booking.court.isActive || booking.court.venue.status !== 'ACTIVE') {
        throw new AppException(
          HttpStatus.CONFLICT,
          'SLOT_UNAVAILABLE',
          'Không thể xác nhận đơn khi sân hoặc cụm sân đang ngừng hoạt động',
        );
      }
      if (booking.startAt.getTime() <= now.getTime()) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'INVALID_STATUS_TRANSITION',
          'Không thể xác nhận đơn đã tới hoặc quá giờ chơi',
        );
      }
    }

    if (to === 'COMPLETED' && booking.endAt.getTime() > now.getTime()) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'INVALID_STATUS_TRANSITION',
        'Chỉ có thể hoàn thành đơn sau khi kết thúc giờ chơi',
      );
    }

    if (to === 'NO_SHOW' && booking.endAt.getTime() > now.getTime()) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'INVALID_STATUS_TRANSITION',
        'Chỉ có thể đánh dấu khách không đến sau khi kết thúc giờ chơi',
      );
    }

    if (to === 'CANCELLED' && actor === 'OWNER') {
      const trimmedReason = extra?.reason?.trim() ?? '';
      if (trimmedReason.length < 3) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          'Chủ sân hủy đơn cần nhập lý do tối thiểu 3 ký tự',
        );
      }
    }

    if (to === 'CANCELLED' && (actor === 'CUSTOMER' || actor === 'OWNER' || actor === 'ADMIN')) {
      const decision = evaluateCancellation({
        status: booking.status,
        startAt: booking.startAt,
        now,
        cancelBeforeHours: resolveBookingCancelBeforeHours(booking),
        actor,
        isPaid: booking.payment?.paidAt != null,
      });
      if (!decision.allowed) {
        const message =
          decision.reason === 'ALREADY_STARTED'
            ? 'Không thể hủy đơn đã bắt đầu hoặc đã qua giờ chơi'
            : decision.reason === 'TOO_LATE'
              ? 'Đã quá thời hạn hủy đơn miễn phí theo quy định của sân'
              : 'Trạng thái đơn hiện tại không cho phép hủy';
        throw new AppException(HttpStatus.CONFLICT, 'CANCELLATION_NOT_ALLOWED', message, {
          reason: decision.reason,
          deadline: decision.deadline?.toISOString() ?? null,
        });
      }
    }

    // Khóa lạc quan theo trạng thái hiện tại
    const updateData: Prisma.BookingUpdateManyMutationInput = {
      status: to,
    };
    if (to === 'CONFIRMED') {
      updateData.confirmedAt = now;
    } else if (to === 'COMPLETED') {
      updateData.completedAt = now;
    } else if (to === 'CANCELLED') {
      updateData.cancelledAt = now;
      updateData.cancelReason = extra?.reason?.trim() || null;
      if (user?.role) {
        updateData.cancelledByRole = user.role;
      } else if (actor !== 'SYSTEM') {
        updateData.cancelledByRole = actor;
      }
    } else if (to === 'REJECTED') {
      updateData.rejectedAt = now;
      updateData.rejectReason = extra?.reason?.trim() || null;
    }

    if ((to === 'CANCELLED' || to === 'REJECTED') && booking.payment?.paidAt != null) {
      const paidCap = booking.payment.receivedAmount ?? booking.payment.amount;
      updateData.refundStatus = 'PENDING';
      updateData.refundAmount =
        typeof paidCap === 'number' ? Math.min(booking.totalPrice, paidCap) : booking.totalPrice;
    }

    const result = await tx.booking.updateMany({
      where: { id: bookingId, status: booking.status },
      data: updateData,
    });

    if (result.count === 0) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'INVALID_STATUS_TRANSITION',
        'Trạng thái đơn vừa được thay đổi, vui lòng tải lại',
      );
    }

    if (to === 'CANCELLED' || to === 'REJECTED') {
      await this.slotLockService.releaseBooking(tx, bookingId);
    }

    const refreshed = await tx.booking.findUnique({
      where: { id: bookingId },
      include: bookingLifecycleInclude,
    });

    if (!refreshed) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Đơn đặt sân không tồn tại');
    }

    return toBookingDetailDto(refreshed, actor, now);
  }

  confirm(bookingId: string, user: AuthUser): Promise<BookingDetailDto> {
    return this.transition(bookingId, 'CONFIRMED', 'OWNER', user);
  }

  reject(bookingId: string, user: AuthUser, reason: string): Promise<BookingDetailDto> {
    return this.transition(bookingId, 'REJECTED', 'OWNER', user, { reason });
  }

  cancel(bookingId: string, user: AuthUser, reason?: string): Promise<BookingDetailDto> {
    const actor: BookingActor =
      user.role === 'ADMIN' ? 'ADMIN' : user.role === 'OWNER' ? 'OWNER' : 'CUSTOMER';
    return this.transition(bookingId, 'CANCELLED', actor, user, { reason });
  }

  complete(bookingId: string, user: AuthUser): Promise<BookingDetailDto> {
    return this.transition(bookingId, 'COMPLETED', 'OWNER', user);
  }

  markNoShow(bookingId: string, user: AuthUser): Promise<BookingDetailDto> {
    return this.transition(bookingId, 'NO_SHOW', 'OWNER', user);
  }

  async markRefundCompleted(
    bookingId: string,
    user: AuthUser,
    input: MarkRefundCompletedInput,
  ): Promise<BookingDetailDto> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        include: bookingLifecycleInclude,
      });

      if (!booking) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Đơn đặt sân không tồn tại');
      }
      if (booking.court.venue.ownerId !== user.id) {
        throw new AppException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'Bạn không có quyền quản lý đơn đặt của sân này',
        );
      }
      if (booking.refundStatus !== 'PENDING') {
        throw new AppException(
          HttpStatus.CONFLICT,
          'INVALID_STATUS_TRANSITION',
          'Đơn đặt sân không ở trạng thái chờ hoàn tiền',
        );
      }

      const result = await tx.booking.updateMany({
        where: { id: bookingId, refundStatus: 'PENDING' },
        data: {
          refundStatus: 'COMPLETED',
          refundedAt: now,
          refundNote: input.refundNote?.trim() || null,
        },
      });
      if (result.count === 0) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'INVALID_STATUS_TRANSITION',
          'Trạng thái hoàn tiền vừa được thay đổi, vui lòng tải lại',
        );
      }

      const refreshed = await tx.booking.findUniqueOrThrow({
        where: { id: bookingId },
        include: bookingLifecycleInclude,
      });
      return toBookingDetailDto(refreshed, 'OWNER', now);
    });
  }

  async getDetail(bookingId: string, user: AuthUser): Promise<BookingDetailDto> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: bookingLifecycleInclude,
    });

    if (!booking) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Đơn đặt sân không tồn tại');
    }

    const isCustomerOwner = user.role === 'CUSTOMER' && booking.customerId === user.id;
    const isVenueOwner = user.role === 'OWNER' && booking.court.venue.ownerId === user.id;
    const isAdmin = user.role === 'ADMIN';

    if (!isCustomerOwner && !isVenueOwner && !isAdmin) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Bạn không có quyền xem đơn đặt sân này',
      );
    }

    const actor: BookingActor = isAdmin ? 'ADMIN' : isVenueOwner ? 'OWNER' : 'CUSTOMER';
    return toBookingDetailDto(booking, actor, new Date());
  }

  async listMine(
    customerId: string,
    query: MyBookingsQuery,
  ): Promise<Paginated<BookingListItemDto>> {
    const now = new Date();
    const where: Prisma.BookingWhereInput = { customerId };
    const hasExplicitStatus = Boolean(query.statuses?.length || query.status);

    if (query.statuses?.length) {
      where.status = { in: query.statuses };
    } else if (query.status) {
      where.status = query.status;
    }

    if (query.upcoming === true) {
      if (!hasExplicitStatus) {
        where.status = { in: ['PENDING', 'CONFIRMED'] };
      }
      where.endAt = { gt: now };
    } else if (query.upcoming === false) {
      where.OR = [
        { status: { in: ['COMPLETED', 'NO_SHOW', 'CANCELLED', 'REJECTED'] } },
        { endAt: { lte: now } },
      ];
    }

    const { skip, take } = toSkipTake(query.page, query.pageSize);
    const [items, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        include: bookingLifecycleInclude,
        orderBy: { startAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.booking.count({ where }),
    ]);

    return paginate(
      items.map((item) => toBookingListItemDto(item, 'CUSTOMER', now)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async listForOwner(
    ownerId: string,
    query: OwnerBookingsQuery,
  ): Promise<Paginated<BookingListItemDto>> {
    const now = new Date();
    const pageSize = Math.min(query.pageSize, 100);
    const where: Prisma.BookingWhereInput = {
      court: {
        venue: { ownerId },
        ...(query.venueId ? { venueId: query.venueId } : {}),
      },
      ...(query.courtId ? { courtId: query.courtId } : {}),
      ...(query.status ? { status: query.status } : {}),
    };

    if (query.from || query.to) {
      where.startAt = {
        ...(query.from ? { gte: vnDateMinuteToUtc(query.from, 0) } : {}),
        ...(query.to ? { lt: vnDateMinuteToUtc(query.to, 1440) } : {}),
      };
    }

    if (query.q) {
      const q = query.q.trim();
      where.OR = [
        { code: { contains: q, mode: 'insensitive' } },
        { contactPhone: { contains: q, mode: 'insensitive' } },
        { customer: { fullName: { contains: q, mode: 'insensitive' } } },
        { walkInCustomerName: { contains: q, mode: 'insensitive' } },
      ];
    }

    const { skip, take } = toSkipTake(query.page, pageSize);
    const [items, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        include: bookingLifecycleInclude,
        orderBy: { startAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.booking.count({ where }),
    ]);

    return paginate(
      items.map((item) => toBookingListItemDto(item, 'OWNER', now)),
      total,
      query.page,
      pageSize,
    );
  }

  private pickSeriesRepresentative(
    members: readonly BookingListItemDto[],
    now: Date,
    filterStatus?: BookingStatus,
  ): BookingListItemDto | undefined {
    if (members.length === 0) return undefined;
    const pool = filterStatus
      ? members.filter((booking) => booking.status === filterStatus)
      : members;
    const candidates = pool.length > 0 ? pool : members;
    const nowMs = now.getTime();
    return (
      candidates.find(
        (booking) =>
          (booking.status === 'PENDING' || booking.status === 'CONFIRMED') &&
          (Date.parse(booking.endAt) > nowMs || booking.allowedActions.length > 0),
      ) ??
      candidates.find((booking) => booking.allowedActions.length > 0) ??
      candidates.find((booking) => Date.parse(booking.endAt) > nowMs) ??
      candidates[0]
    );
  }

  async listGroupedForOwner(
    ownerId: string,
    query: OwnerBookingsQuery,
  ): Promise<Paginated<OwnerBookingGroupDto>> {
    const pageSize = Math.min(query.pageSize, 100);
    const { skip, take } = toSkipTake(query.page, pageSize);

    const conditions: Prisma.Sql[] = [Prisma.sql`v."ownerId" = ${ownerId}`];
    if (query.venueId) {
      conditions.push(Prisma.sql`c."venueId" = ${query.venueId}`);
    }
    if (query.courtId) {
      conditions.push(Prisma.sql`b."courtId" = ${query.courtId}`);
    }
    if (query.status) {
      conditions.push(Prisma.sql`b.status = ${query.status}::"BookingStatus"`);
    }
    if (query.from) {
      conditions.push(Prisma.sql`b."startAt" >= ${vnDateMinuteToUtc(query.from, 0)}`);
    }
    if (query.to) {
      conditions.push(Prisma.sql`b."startAt" < ${vnDateMinuteToUtc(query.to, 1440)}`);
    }
    if (query.q) {
      const pattern = `%${query.q.trim()}%`;
      conditions.push(
        Prisma.sql`(b.code ILIKE ${pattern} OR b."contactPhone" ILIKE ${pattern} OR u."fullName" ILIKE ${pattern} OR b."walkInCustomerName" ILIKE ${pattern})`,
      );
    }

    const whereClause = Prisma.join(conditions, ' AND ');
    const pageRows = await this.prisma.$queryRaw<GroupedBookingPageRow[]>(Prisma.sql`
      WITH filtered AS (
        SELECT
          b.id,
          b."recurringSeriesId",
          b."startAt",
          COALESCE('series:' || b."recurringSeriesId", 'booking:' || b.id) AS group_key
        FROM "Booking" b
        INNER JOIN "Court" c ON c.id = b."courtId"
        INNER JOIN "Venue" v ON v.id = c."venueId"
        LEFT JOIN "User" u ON u.id = b."customerId"
        WHERE ${whereClause}
      ),
      grouped AS (
        SELECT
          group_key,
          "recurringSeriesId",
          CASE WHEN "recurringSeriesId" IS NULL THEN MIN(id) ELSE NULL END AS "singleId",
          MAX("startAt") AS sort_start,
          MAX(id) AS sort_id
        FROM filtered
        GROUP BY group_key, "recurringSeriesId"
      )
      SELECT
        "recurringSeriesId",
        "singleId",
        COUNT(*) OVER()::int AS "totalGroups"
      FROM grouped
      ORDER BY sort_start DESC, sort_id DESC
      OFFSET ${skip}
      LIMIT ${take}
    `);

    if (!pageRows.length) {
      let total = 0;
      if (skip > 0) {
        const countRows = await this.prisma.$queryRaw<{ total: number }[]>(Prisma.sql`
          SELECT COUNT(DISTINCT COALESCE('series:' || b."recurringSeriesId", 'booking:' || b.id))::int AS total
          FROM "Booking" b
          INNER JOIN "Court" c ON c.id = b."courtId"
          INNER JOIN "Venue" v ON v.id = c."venueId"
          LEFT JOIN "User" u ON u.id = b."customerId"
          WHERE ${whereClause}
        `);
        total = countRows[0]?.total ?? 0;
      }
      return paginate([], total, query.page, pageSize);
    }

    const total = pageRows[0]?.totalGroups ?? 0;
    const seriesIds = pageRows.flatMap((item) =>
      item.recurringSeriesId ? [item.recurringSeriesId] : [],
    );
    const singleIds = pageRows.flatMap((item) =>
      !item.recurringSeriesId && item.singleId ? [item.singleId] : [],
    );

    const orConditions: Prisma.BookingWhereInput[] = [];
    if (singleIds.length > 0) orConditions.push({ id: { in: singleIds } });
    if (seriesIds.length > 0) orConditions.push({ recurringSeriesId: { in: seriesIds } });

    const records = await this.prisma.booking.findMany({
      where: {
        court: { venue: { ownerId } },
        OR: orConditions,
      },
      include: bookingLifecycleInclude,
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    });

    const now = new Date();
    const mapped = records.map((item) => toBookingListItemDto(item, 'OWNER', now));
    const result: OwnerBookingGroupDto[] = [];
    for (const entry of pageRows) {
      if (entry.recurringSeriesId) {
        const members = mapped.filter(
          (booking) => booking.recurringSeriesId === entry.recurringSeriesId,
        );
        const representative = this.pickSeriesRepresentative(members, now, query.status);
        if (!representative) continue;
        result.push({ ...representative, seriesBookings: members });
      } else if (entry.singleId) {
        const single = mapped.find((booking) => booking.id === entry.singleId);
        if (!single) continue;
        result.push(single);
      }
    }
    return paginate(result, total, query.page, pageSize);
  }
}
