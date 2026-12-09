import { EventEmitter2 } from '@nestjs/event-emitter';
import { mockDeep, type DeepMockProxy } from 'jest-mock-extended';
import type { AuthUser } from '@sango/shared';
import { AppException } from '../../common/exceptions/app.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { SlotLockService } from '../bookings/slot-lock.service';
import { BookingLifecycleCron } from './booking-lifecycle.cron';
import { BookingLifecycleService } from './booking-lifecycle.service';

describe('BookingLifecycleService & Cron', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let slotLockService: jest.Mocked<SlotLockService>;
  let eventEmitter: jest.Mocked<EventEmitter2>;
  let service: BookingLifecycleService;
  let cron: BookingLifecycleCron;

  const customerUser: AuthUser = {
    id: 'cust-1',
    email: 'c@sango.vn',
    fullName: 'Khách',
    role: 'CUSTOMER',
    ownerStatus: 'NONE',
  };

  const ownerUser: AuthUser = {
    id: 'owner-1',
    email: 'o@sango.vn',
    fullName: 'Chủ sân',
    role: 'OWNER',
    ownerStatus: 'APPROVED',
  };

  const makeRecord = (overrides: Record<string, unknown> = {}) => ({
    id: 'bk-1',
    code: 'SG261120ABCD',
    customerId: 'cust-1',
    courtId: 'court-1',
    startAt: new Date('2026-11-20T11:00:00.000Z'),
    endAt: new Date('2026-11-20T12:00:00.000Z'),
    totalPrice: 150000,
    priceBreakdown: [],
    status: 'PENDING' as const,
    cancelBeforeHours: 2,
    sportSnapshot: null,
    refundStatus: 'NONE' as const,
    refundAmount: 0,
    refundedAt: null,
    refundNote: null,
    cancelledByRole: null,
    isWalkIn: false,
    walkInCustomerName: null,
    contactPhone: '0901234567',
    note: null,
    cancelReason: null,
    rejectReason: null,
    confirmedAt: null,
    rejectedAt: null,
    cancelledAt: null,
    completedAt: null,
    recurringSeriesId: null,
    paymentCode: null,
    payment: null,
    createdAt: new Date('2026-11-19T10:00:00.000Z'),
    updatedAt: new Date('2026-11-19T10:00:00.000Z'),
    court: {
      id: 'court-1',
      name: 'Sân 1',
      sport: 'FOOTBALL' as const,
      isActive: true,
      venue: {
        id: 'venue-1',
        name: 'Sân A',
        slug: 'san-a',
        address: '123 Đường A',
        ownerId: 'owner-1',
        status: 'ACTIVE' as const,
        cancelBeforeHours: 2,
      },
    },
    customer: {
      id: 'cust-1',
      fullName: 'Khách',
      phone: '0901234567',
    },
    review: null,
    ...overrides,
  });

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-20T08:00:00.000Z'));
    prisma = mockDeep<PrismaService>();
    slotLockService = {
      releaseBooking: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<SlotLockService>;
    eventEmitter = {
      emit: jest.fn(),
    } as unknown as jest.Mocked<EventEmitter2>;

    prisma.$transaction.mockImplementation((fn) => fn(prisma));

    service = new BookingLifecycleService(prisma, slotLockService, eventEmitter);
    cron = new BookingLifecycleCron(prisma, service);
  });

  afterEach(() => jest.useRealTimers());

  it('gom chuỗi bằng SQL phân trang và chọn buổi sớm nhất còn hiệu lực làm đại diện', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([
      { recurringSeriesId: 's1', singleId: null, totalGroups: 2 },
    ] as never);
    prisma.booking.findMany.mockResolvedValueOnce([
      makeRecord({
        id: 'b2',
        recurringSeriesId: 's1',
        startAt: new Date('2026-11-21T11:00:00Z'),
        endAt: new Date('2026-11-21T12:00:00Z'),
      }),
      makeRecord({
        id: 'b3',
        recurringSeriesId: 's1',
        startAt: new Date('2026-11-28T11:00:00Z'),
        endAt: new Date('2026-11-28T12:00:00Z'),
      }),
    ] as never);
    const result = await service.listGroupedForOwner('owner-1', {
      page: 1,
      pageSize: 1,
      status: 'PENDING',
    });
    expect(result.total).toBe(2);
    expect(result.totalPages).toBe(2);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].id).toBe('b2');
    expect(result.items[0].seriesBookings?.map((booking) => booking.id)).toEqual(['b2', 'b3']);
    expect(prisma.booking.findMany.mock.calls[0][0]?.where).toMatchObject({
      court: { venue: { ownerId: 'owner-1' } },
      OR: [{ recurringSeriesId: { in: ['s1'] } }],
    });
  });

  it('không lặp chuỗi ở trang kế tiếp và trả đơn lẻ không có seriesBookings', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([
      { recurringSeriesId: null, singleId: 'b1', totalGroups: 2 },
    ] as never);
    prisma.booking.findMany.mockResolvedValueOnce([
      makeRecord({ id: 'b1', recurringSeriesId: null }),
    ] as never);
    const result = await service.listGroupedForOwner('owner-1', { page: 2, pageSize: 1, q: 'SG' });
    expect(result.total).toBe(2);
    expect(result.items.map((item) => item.id)).toEqual(['b1']);
    expect(result.items[0].seriesBookings).toBeUndefined();
  });

  it('listMine hỗ trợ statuses kết hợp upcoming=true', async () => {
    prisma.booking.findMany.mockResolvedValueOnce([]);
    prisma.booking.count.mockResolvedValueOnce(0);

    await service.listMine('cust-1', {
      page: 1,
      pageSize: 20,
      statuses: ['PENDING', 'CONFIRMED'],
      upcoming: true,
    });

    expect(prisma.booking.findMany.mock.calls[0][0]?.where).toEqual({
      customerId: 'cust-1',
      status: { in: ['PENDING', 'CONFIRMED'] },
      endAt: { gt: new Date('2026-11-20T08:00:00.000Z') },
    });
  });

  it('từ chối xác nhận khi sân hoặc cụm sân không còn hoạt động', async () => {
    prisma.booking.findUnique.mockResolvedValue(
      makeRecord({
        status: 'PENDING',
        court: {
          id: 'court-1',
          name: 'Sân 1',
          sport: 'FOOTBALL' as const,
          isActive: false,
          venue: {
            id: 'venue-1',
            name: 'Sân A',
            slug: 'san-a',
            address: '123 Đường A',
            ownerId: 'owner-1',
            status: 'ACTIVE' as const,
            cancelBeforeHours: 2,
          },
        },
      }),
    );

    await expect(service.confirm('bk-1', ownerUser)).rejects.toMatchObject({
      status: 409,
      response: { code: 'SLOT_UNAVAILABLE' },
    });
  });

  it('OWNER hủy đơn CONFIRMED cần lý do >= 3 ký tự, lưu cancelledByRole và đánh dấu hoàn tiền khi đã thanh toán', async () => {
    const paidBooking = makeRecord({
      status: 'CONFIRMED',
      paymentCode: 'SGPAY1',
      payment: {
        code: 'SGPAY1',
        expiresAt: new Date('2026-11-20T09:00:00.000Z'),
        verificationEnabled: true,
        transactionId: 'tx-1',
        paidAt: new Date('2026-11-19T10:05:00.000Z'),
        completionFailedAt: null,
      },
    });
    prisma.booking.findUnique.mockResolvedValueOnce(paidBooking);

    await expect(service.cancel('bk-1', ownerUser, 'ab')).rejects.toMatchObject({
      status: 400,
      response: { code: 'VALIDATION_ERROR' },
    });

    const cancelledPaid = makeRecord({
      ...paidBooking,
      status: 'CANCELLED',
      cancelledAt: new Date('2026-11-20T08:00:00.000Z'),
      cancelReason: 'Mất điện đột xuất',
      cancelledByRole: 'OWNER',
      refundStatus: 'PENDING',
      refundAmount: 150000,
    });
    prisma.booking.findUnique
      .mockResolvedValueOnce(paidBooking)
      .mockResolvedValueOnce(cancelledPaid);
    prisma.booking.updateMany.mockResolvedValue({ count: 1 });

    const res = await service.cancel('bk-1', ownerUser, 'Mất điện đột xuất');
    expect(res.status).toBe('CANCELLED');
    expect(res.refundStatus).toBe('PENDING');
    expect(res.refundAmount).toBe(150000);
    expect(prisma.booking.updateMany.mock.calls[0][0]?.data).toMatchObject({
      status: 'CANCELLED',
      cancelledByRole: 'OWNER',
      refundStatus: 'PENDING',
      refundAmount: 150000,
    });
  });

  it('OWNER đánh dấu NO_SHOW sau endAt và hoàn tất hoàn tiền', async () => {
    const confirmed = makeRecord({
      status: 'CONFIRMED',
      startAt: new Date('2026-11-20T06:00:00.000Z'),
      endAt: new Date('2026-11-20T07:00:00.000Z'),
    });
    const noShow = makeRecord({ ...confirmed, status: 'NO_SHOW' });
    prisma.booking.findUnique.mockResolvedValueOnce(confirmed).mockResolvedValueOnce(noShow);
    prisma.booking.updateMany.mockResolvedValueOnce({ count: 1 });

    const noShowRes = await service.markNoShow('bk-1', ownerUser);
    expect(noShowRes.status).toBe('NO_SHOW');
    expect(slotLockService.releaseBooking.mock.calls).toHaveLength(0);

    const pendingRefund = makeRecord({
      status: 'CANCELLED',
      refundStatus: 'PENDING',
      refundAmount: 150000,
    });
    const completedRefund = makeRecord({
      status: 'CANCELLED',
      refundStatus: 'COMPLETED',
      refundAmount: 150000,
      refundedAt: new Date('2026-11-20T08:00:00.000Z'),
      refundNote: 'Đã chuyển khoản lại',
    });
    prisma.booking.findUnique.mockResolvedValueOnce(pendingRefund);
    prisma.booking.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.booking.findUniqueOrThrow.mockResolvedValueOnce(completedRefund);

    const refundRes = await service.markRefundCompleted('bk-1', ownerUser, {
      refundNote: 'Đã chuyển khoản lại',
    });
    expect(refundRes.refundStatus).toBe('COMPLETED');
    expect(refundRes.refundNote).toBe('Đã chuyển khoản lại');
  });

  it('dùng snapshot booking.cancelBeforeHours thay vì giá trị mới của venue', async () => {
    // Booking snapshot = 1h (deadline 10:00Z), venue hiện tại = 4h (deadline 07:00Z). now = 08:00Z -> vẫn cho hủy!
    const snapshotBooking = makeRecord({
      status: 'CONFIRMED',
      cancelBeforeHours: 1,
      court: {
        id: 'court-1',
        name: 'Sân 1',
        sport: 'FOOTBALL' as const,
        isActive: true,
        venue: {
          id: 'venue-1',
          name: 'Sân A',
          slug: 'san-a',
          address: '123 Đường A',
          ownerId: 'owner-1',
          status: 'ACTIVE' as const,
          cancelBeforeHours: 4,
        },
      },
    });
    const cancelled = makeRecord({ ...snapshotBooking, status: 'CANCELLED' });
    prisma.booking.findUnique
      .mockResolvedValueOnce(snapshotBooking)
      .mockResolvedValueOnce(cancelled);
    prisma.booking.updateMany.mockResolvedValueOnce({ count: 1 });

    const res = await service.cancel('bk-1', customerUser, 'Đổi kế hoạch');
    expect(res.status).toBe('CANCELLED');
    expect(res.venueCancelBeforeHours).toBe(1);
  });

  it('đơn chờ xác nhận không hiển thị hạn hủy dành cho đơn đã xác nhận', async () => {
    prisma.booking.findUnique.mockResolvedValue(makeRecord({ status: 'PENDING' }));
    const detail = await service.getDetail('bk-1', customerUser);
    expect(detail.allowedActions).toContain('CANCEL');
    expect(detail.cancelDeadline).toBeNull();
  });

  it('từ chối chuyển trạng thái không hợp lệ (COMPLETED -> CANCELLED) với 409', async () => {
    prisma.booking.findUnique.mockResolvedValue(makeRecord({ status: 'COMPLETED' }));

    await expect(
      service.transition('bk-1', 'CANCELLED', 'CUSTOMER', customerUser),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'INVALID_STATUS_TRANSITION' },
    });
  });

  it('từ chối chủ sân khác với 403 FORBIDDEN', async () => {
    prisma.booking.findUnique.mockResolvedValue(makeRecord());

    await expect(
      service.transition('bk-1', 'CONFIRMED', 'OWNER', { ...ownerUser, id: 'other-owner' }),
    ).rejects.toMatchObject({
      status: 403,
      response: { code: 'FORBIDDEN' },
    });
  });

  it('từ chối hủy đơn CONFIRMED quá hạn với 409 CANCELLATION_NOT_ALLOWED', async () => {
    prisma.booking.findUnique.mockResolvedValue(makeRecord({ status: 'CONFIRMED' }));

    // startAt = 11:00Z, cancelBeforeHours = 2 => deadline = 09:00Z; now = 10:00Z
    await expect(
      service.transition('bk-1', 'CANCELLED', 'CUSTOMER', customerUser, {
        now: new Date('2026-11-20T10:00:00.000Z'),
      }),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'CANCELLATION_NOT_ALLOWED' },
    });
  });

  it('hủy đơn thành công giải phóng SlotLock và phát sự kiện', async () => {
    const initial = makeRecord({ status: 'PENDING' });
    const cancelled = makeRecord({
      status: 'CANCELLED',
      cancelledAt: new Date('2026-11-20T08:00:00.000Z'),
      cancelReason: 'Bận việc',
    });
    prisma.booking.findUnique.mockResolvedValueOnce(initial).mockResolvedValueOnce(cancelled);
    prisma.booking.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.transition('bk-1', 'CANCELLED', 'CUSTOMER', customerUser, {
      reason: 'Bận việc',
      now: new Date('2026-11-20T08:00:00.000Z'),
    });

    expect(result.status).toBe('CANCELLED');
    expect(slotLockService.releaseBooking.mock.calls).toHaveLength(1);
    expect(eventEmitter.emit.mock.calls).toEqual([['booking.cancelled', { bookingId: 'bk-1' }]]);
  });

  it('trả 409 INVALID_STATUS_TRANSITION khi khóa lạc quan updateMany trả count = 0', async () => {
    prisma.booking.findUnique.mockResolvedValue(makeRecord({ status: 'PENDING' }));
    prisma.booking.updateMany.mockResolvedValue({ count: 0 });

    try {
      await service.transition('bk-1', 'CONFIRMED', 'OWNER', ownerUser, {
        now: new Date('2026-11-20T08:00:00.000Z'),
      });
      fail('Phải ném lỗi');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(409);
    }
  });

  it('cron dùng advisory lock, bỏ qua đơn đã thanh toán và giới hạn 100 đơn/lượt', async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([{ locked: true }] as never)
      .mockResolvedValueOnce([{ pg_advisory_unlock: true }] as never);
    prisma.booking.findMany
      .mockResolvedValueOnce([{ id: 'bk-complete' }] as never)
      .mockResolvedValueOnce([{ id: 'bk-reject' }] as never);

    const transitionSpy = jest.spyOn(service, 'transition').mockResolvedValue({} as never);

    const res = await cron.handleLifecycleTransitions();

    expect(res).toEqual({ completed: 1, rejected: 1 });
    expect(prisma.booking.findMany.mock.calls[0][0]).toMatchObject({
      where: {
        status: 'CONFIRMED',
        endAt: { lte: new Date('2026-11-20T06:00:00.000Z') },
      },
      orderBy: { startAt: 'asc' },
      take: 100,
    });
    expect(prisma.booking.findMany.mock.calls[1][0]).toMatchObject({
      where: {
        status: 'PENDING',
        startAt: { lte: new Date('2026-11-20T08:00:00.000Z') },
        OR: [{ paymentCode: null }, { payment: { paidAt: null } }],
      },
      orderBy: { startAt: 'asc' },
      take: 100,
    });
    expect(transitionSpy).toHaveBeenNthCalledWith(
      1,
      'bk-complete',
      'COMPLETED',
      'SYSTEM',
      undefined,
      expect.objectContaining({ now: new Date('2026-11-20T08:00:00.000Z') }),
    );
    expect(transitionSpy).toHaveBeenNthCalledWith(
      2,
      'bk-reject',
      'REJECTED',
      'SYSTEM',
      undefined,
      expect.objectContaining({ reason: 'Quá hạn xác nhận' }),
    );
  });

  it('cron bỏ qua nếu không lấy được advisory lock', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([{ locked: false }] as never);
    const res = await cron.handleLifecycleTransitions();
    expect(res).toEqual({ completed: 0, rejected: 0 });
    expect(prisma.booking.findMany.mock.calls).toHaveLength(0);
  });

  it('chặn trần refundAmount theo số tiền thực trả của BookingPayment', async () => {
    const initial = makeRecord({
      status: 'CONFIRMED',
      totalPrice: 500_000,
      payment: {
        code: 'SGPAID1',
        expiresAt: new Date('2026-11-20T07:00:00.000Z'),
        verificationEnabled: true,
        transactionId: 'tx-1',
        paidAt: new Date('2026-11-19T12:00:00.000Z'),
        completionFailedAt: null,
        failureReason: null,
        bankBin: '970422',
        amount: 200_000,
        receivedAmount: 200_000,
      },
    });
    const cancelled = makeRecord({
      ...initial,
      status: 'CANCELLED',
      refundStatus: 'PENDING',
      refundAmount: 200_000,
    });
    prisma.booking.findUnique.mockResolvedValueOnce(initial).mockResolvedValueOnce(cancelled);
    prisma.booking.updateMany.mockResolvedValue({ count: 1 });

    await service.transition('bk-1', 'CANCELLED', 'CUSTOMER', customerUser, {
      now: new Date('2026-11-20T08:00:00.000Z'),
    });

    expect(prisma.booking.updateMany.mock.calls[0]?.[0]).toMatchObject({
      data: {
        status: 'CANCELLED',
        refundStatus: 'PENDING',
        refundAmount: 200_000,
      },
    });
  });
});
