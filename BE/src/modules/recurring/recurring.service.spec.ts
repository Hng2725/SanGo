import { EventEmitter2 } from '@nestjs/event-emitter';
import { mockDeep, type DeepMockProxy } from 'jest-mock-extended';
import type { AuthUser } from '@sango/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { BookingLifecycleService } from '../booking-lifecycle/booking-lifecycle.service';
import { BookingsService } from '../bookings/bookings.service';
import { SlotLockService } from '../bookings/slot-lock.service';
import { PricingService } from '../pricing/pricing.service';
import { PaymentsService } from '../payments/payments.service';
import { OwnerPaymentSettingsService } from '../stats/owner-payment-settings.service';
import { RecurringService } from './recurring.service';
import { AppEvents } from '../../common/events/app-events';

describe('RecurringService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let bookingsService: jest.Mocked<BookingsService>;
  let slotLockService: jest.Mocked<SlotLockService>;
  let pricingService: jest.Mocked<PricingService>;
  let bookingLifecycleService: jest.Mocked<BookingLifecycleService>;
  let eventEmitter: jest.Mocked<EventEmitter2>;
  const getTransfer = jest.fn();
  let service: RecurringService;

  const customer: AuthUser = {
    id: 'cust-1',
    email: 'c@sango.vn',
    fullName: 'Khách',
    role: 'CUSTOMER',
    ownerStatus: 'NONE',
  };

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-28T03:00:00.000Z'));
    prisma = mockDeep<PrismaService>();
    prisma.$transaction.mockImplementation((fn) => fn(prisma));
    bookingsService = {
      assertSlotsBookable: jest.fn().mockResolvedValue(undefined),
      createBookingInTx: jest.fn().mockResolvedValue({ id: 'bk-new' }),
    } as unknown as jest.Mocked<BookingsService>;
    slotLockService = {
      findLocked: jest.fn().mockResolvedValue([]),
      purgeExpiredHoldLocks: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<SlotLockService>;
    pricingService = {
      quote: jest.fn().mockResolvedValue({ total: 150_000, breakdown: [] }),
    } as unknown as jest.Mocked<PricingService>;
    bookingLifecycleService = {
      transitionInTx: jest.fn().mockResolvedValue({}),
    } as unknown as jest.Mocked<BookingLifecycleService>;
    eventEmitter = {
      emit: jest.fn(),
    } as unknown as jest.Mocked<EventEmitter2>;
    getTransfer.mockReset().mockResolvedValue(null);

    service = new RecurringService(
      prisma,
      bookingsService,
      slotLockService,
      pricingService,
      bookingLifecycleService,
      eventEmitter,
      { get: getTransfer } as unknown as OwnerPaymentSettingsService,
      {
        quote: jest.fn(),
        claim: jest.fn(),
        requiresVerification: jest.fn(),
      } as unknown as PaymentsService,
    );
  });

  afterEach(() => jest.useRealTimers());

  describe('recurring payment', () => {
    const input = {
      courtId: 'court-1',
      firstDate: '2026-12-01',
      startMinute: 1080,
      slotCount: 1,
      weeks: 2,
      skipConflicts: false,
    };
    const conflict = {
      startAt: new Date('2026-12-08T11:00:00.000Z'),
      bookingId: 'bk-existing',
      holdId: null,
      expiresAt: null,
    };

    beforeEach(() => {
      prisma.court.findUnique.mockResolvedValue({
        id: 'court-1',
        name: 'Sân 1',
        venueId: 'venue-1',
        isActive: true,
        venue: { id: 'venue-1', name: 'Cụm sân A', status: 'ACTIVE', ownerId: 'owner-1' },
      } as never);
    });

    it('returns the venue transfer settings and prices only the available dates', async () => {
      const transfer = { accountNumber: '001234', bankName: 'ACB', qrImageDataUrl: null };
      getTransfer.mockResolvedValue(transfer);
      slotLockService.findLocked.mockResolvedValueOnce([]).mockResolvedValueOnce([conflict]);

      await expect(
        service.payment(customer.id, { ...input, skipConflicts: true }),
      ).resolves.toEqual({
        transfer,
        totalPrice: 150_000,
        courtName: 'Sân 1',
        venueName: 'Cụm sân A',
        availableDates: ['2026-12-01'],
        skippedDates: ['2026-12-08'],
      });
      expect(getTransfer).toHaveBeenCalledWith('owner-1');
      expect(prisma.recurringSeries.create.mock.calls).toHaveLength(0);
    });

    it('returns no transfer account when none is configured', async () => {
      await expect(service.payment(customer.id, input)).resolves.toMatchObject({
        transfer: null,
        totalPrice: 300_000,
      });
    });

    it('holds each reviewed date with the same five-minute expiry', async () => {
      prisma.bookingHold.create
        .mockResolvedValueOnce({ id: 'hold-1' } as never)
        .mockResolvedValueOnce({ id: 'hold-2' } as never);
      const dates = ['2026-12-01', '2026-12-08'];
      const result = await service.holdPayment('cust-1', {
        ...input,
        expectedDates: dates,
        expectedTotalPrice: 300_000,
      });
      expect(result).toMatchObject({
        holdIds: ['hold-1', 'hold-2'],
        expiresAt: '2026-11-28T03:05:00.000Z',
        availableDates: dates,
      });
      expect(prisma.slotLock.createMany.mock.calls.map(([args]) => args.data)).toEqual(
        dates.map((date, index) => [
          {
            courtId: 'court-1',
            holdId: `hold-${index + 1}`,
            expiresAt: new Date(result.expiresAt),
            startAt: new Date(`${date}T11:00:00.000Z`),
          },
        ]),
      );
    });

    it('holds and charges only the dates selected by the customer', async () => {
      prisma.bookingHold.create.mockResolvedValueOnce({ id: 'hold-selected' } as never);
      const result = await service.holdPayment('cust-1', {
        ...input,
        skipConflicts: true,
        expectedDates: ['2026-12-08'],
        expectedTotalPrice: 150_000,
      });
      expect(result.availableDates).toEqual(['2026-12-08']);
      expect(result.skippedDates).toEqual(['2026-12-01']);
      expect(result.totalPrice).toBe(150_000);
      expect(prisma.slotLock.createMany.mock.calls).toHaveLength(1);
    });

    it('passes the reviewed hold into booking creation and stops if it has expired', async () => {
      prisma.recurringSeries.create.mockResolvedValue({ id: 'series-1' } as never);
      const expired = new Error('expired hold');
      bookingsService.createBookingInTx.mockRejectedValueOnce(expired);
      await expect(
        service.create('cust-1', {
          ...input,
          weeks: 1,
          contactPhone: '0901234567',
          holdIds: ['hold-1'],
          expectedDates: ['2026-12-01'],
          expectedTotalPrice: 150_000,
        }),
      ).rejects.toBe(expired);
      expect(bookingsService.createBookingInTx.mock.calls).toEqual([
        [prisma, 'cust-1', expect.objectContaining({ holdId: 'hold-1' }), expect.anything()],
      ]);
      expect(slotLockService.findLocked.mock.calls).toHaveLength(0);
      expect(eventEmitter.emit.mock.calls).toHaveLength(0);
    });

    it('blocks transfer details for a conflict without skipping or no available date', async () => {
      slotLockService.findLocked.mockResolvedValueOnce([]).mockResolvedValueOnce([conflict]);
      await expect(service.payment(customer.id, input)).rejects.toMatchObject({
        status: 409,
        response: { code: 'SLOT_ALREADY_BOOKED' },
      });

      slotLockService.findLocked.mockResolvedValue([conflict]);
      await expect(
        service.payment(customer.id, { ...input, skipConflicts: true }),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'SLOT_UNAVAILABLE' },
      });
      expect(getTransfer).not.toHaveBeenCalled();
    });

    it('blocks transfer details for an inactive court', async () => {
      prisma.court.findUnique.mockResolvedValue({ isActive: false } as never);
      await expect(service.payment(customer.id, input)).rejects.toMatchObject({
        status: 404,
        response: { code: 'NOT_FOUND' },
      });
      expect(getTransfer).not.toHaveBeenCalled();
    });

    it('rejects a change to the selected dates before creating a series, even when skipping', async () => {
      slotLockService.findLocked.mockResolvedValueOnce([]).mockResolvedValueOnce([conflict]);
      await expect(
        service.create('cust-1', {
          ...input,
          contactPhone: '0901234567',
          skipConflicts: true,
          expectedDates: ['2026-12-01', '2026-12-08'],
          expectedTotalPrice: 150_000,
        }),
      ).rejects.toMatchObject({ status: 409, response: { code: 'CONFLICT' } });
      expect(prisma.recurringSeries.create.mock.calls).toHaveLength(0);
    });

    it('rejects a changed quote before creating a series', async () => {
      prisma.recurringSeries.create.mockResolvedValue({ id: 'series-1' } as never);
      prisma.booking.findMany.mockResolvedValue([] as never);
      await expect(
        service.create('cust-1', {
          ...input,
          contactPhone: '0901234567',
          expectedTotalPrice: 200_000,
        }),
      ).rejects.toMatchObject({ status: 409, response: { code: 'CONFLICT' } });
      expect(prisma.recurringSeries.create.mock.calls).toHaveLength(0);
    });

    it('rejects the series if the transaction recalculates a different total', async () => {
      prisma.recurringSeries.create.mockResolvedValue({ id: 'series-1' } as never);
      prisma.booking.findMany.mockResolvedValue([
        { totalPrice: 150_000 },
        { totalPrice: 200_000 },
      ] as never);
      await expect(
        service.create('cust-1', {
          ...input,
          contactPhone: '0901234567',
          expectedDates: ['2026-12-01', '2026-12-08'],
          expectedTotalPrice: 300_000,
        }),
      ).rejects.toMatchObject({ status: 409, response: { code: 'CONFLICT' } });
      expect(prisma.recurringSeries.create.mock.calls).toHaveLength(1);
      expect(eventEmitter.emit.mock.calls).toHaveLength(0);
    });
  });

  it('trả 409 SLOT_ALREADY_BOOKED khi có tuần trùng và skipConflicts = false', async () => {
    prisma.court.findUnique.mockResolvedValue({
      id: 'court-1',
      venueId: 'venue-1',
      isActive: true,
      venue: { id: 'venue-1', status: 'ACTIVE' },
    } as never);

    // Tuần 1 trống, tuần 2 bị đặt
    slotLockService.findLocked.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        startAt: new Date('2026-12-08T11:00:00.000Z'),
        bookingId: 'bk-existing',
        holdId: null,
        expiresAt: null,
      },
    ]);

    await expect(
      service.create('cust-1', {
        courtId: 'court-1',
        firstDate: '2026-12-01',
        startMinute: 1080,
        slotCount: 1,
        weeks: 2,
        contactPhone: '0901234567',
        skipConflicts: false,
      }),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        code: 'SLOT_ALREADY_BOOKED',
        details: { conflictedDates: ['2026-12-08'] },
      },
    });
  });

  it('khóa User rồi Court trước khi tạo chuỗi và tạo đúng số đơn khi bỏ qua tuần trùng', async () => {
    prisma.court.findUnique.mockResolvedValue({
      id: 'court-1',
      venueId: 'venue-1',
      isActive: true,
      venue: { id: 'venue-1', status: 'ACTIVE' },
    } as never);

    slotLockService.findLocked
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          startAt: new Date('2026-12-08T11:00:00.000Z'),
          bookingId: 'bk-existing',
          holdId: null,
          expiresAt: null,
        },
      ])
      .mockResolvedValueOnce([]);

    prisma.recurringSeries.create.mockResolvedValue({ id: 'series-1' } as never);
    prisma.recurringSeries.findUniqueOrThrow.mockResolvedValue({
      id: 'series-1',
      customerId: 'cust-1',
      courtId: 'court-1',
      dayOfWeek: 2,
      startMinute: 1080,
      slotCount: 1,
      firstDate: '2026-12-01',
      weeks: 3,
      status: 'ACTIVE',
      createdAt: new Date('2026-11-27T10:00:00.000Z'),
      court: {
        id: 'court-1',
        name: 'Sân 1',
        sport: 'FOOTBALL',
        venue: { id: 'venue-1', name: 'Sân A', slug: 'san-a', address: '123 A', ownerId: 'o1' },
      },
      bookings: [
        {
          status: 'PENDING',
          startAt: new Date('2026-12-01T11:00:00Z'),
          endAt: new Date('2026-12-01T12:00:00Z'),
        },
        {
          status: 'PENDING',
          startAt: new Date('2026-12-08T11:00:00Z'),
          endAt: new Date('2026-12-08T12:00:00Z'),
        },
      ],
    } as never);
    prisma.booking.findMany.mockResolvedValue([] as never);

    const res = await service.create('cust-1', {
      courtId: 'court-1',
      firstDate: '2026-12-01',
      startMinute: 1080,
      slotCount: 1,
      weeks: 3,
      contactPhone: '0901234567',
      skipConflicts: true,
    });

    expect(bookingsService.createBookingInTx.mock.calls).toHaveLength(2);
    expect(res.skippedDates).toEqual(['2026-12-08']);
    expect(prisma.$queryRaw.mock.calls).toEqual([
      [['SELECT id FROM "User" WHERE id = ', ' FOR UPDATE'], 'cust-1'],
      [['SELECT id FROM "Court" WHERE id = ', ' FOR UPDATE'], 'court-1'],
    ]);
    const [userLockOrder, courtLockOrder] = prisma.$queryRaw.mock.invocationCallOrder;
    const [seriesCreateOrder] = prisma.recurringSeries.create.mock.invocationCallOrder;
    const [bookingCreateOrder] = bookingsService.createBookingInTx.mock.invocationCallOrder;
    expect(userLockOrder).toBeLessThan(courtLockOrder);
    expect(courtLockOrder).toBeLessThan(seriesCreateOrder);
    expect(seriesCreateOrder).toBeLessThan(bookingCreateOrder);
  });

  it('hủy chuỗi chỉ hủy các đơn còn trong hạn và bỏ qua đơn quá hạn hủy', async () => {
    const farFuture = new Date(Date.now() + 24 * 3600_000);
    const tooClose = new Date(Date.now() + 30 * 60_000); // 30p < cancelBeforeHours=2

    prisma.recurringSeries.findUnique.mockResolvedValue({
      id: 'series-1',
      customerId: 'cust-1',
      bookings: [
        {
          id: 'bk-ok',
          status: 'CONFIRMED',
          startAt: farFuture,
          court: { venue: { cancelBeforeHours: 2 } },
        },
        {
          id: 'bk-late',
          status: 'CONFIRMED',
          startAt: tooClose,
          court: { venue: { cancelBeforeHours: 2 } },
        },
      ],
    } as never);

    prisma.recurringSeries.update.mockResolvedValue({
      id: 'series-1',
      customerId: 'cust-1',
      courtId: 'court-1',
      dayOfWeek: 2,
      startMinute: 1080,
      slotCount: 1,
      firstDate: '2026-12-01',
      weeks: 2,
      status: 'CANCELLED',
      createdAt: new Date('2026-11-27T10:00:00.000Z'),
      court: {
        id: 'court-1',
        name: 'Sân 1',
        sport: 'FOOTBALL',
        venue: { id: 'venue-1', name: 'Sân A', slug: 'san-a', address: '123 A', ownerId: 'o1' },
      },
      bookings: [
        { status: 'CANCELLED', startAt: farFuture, endAt: new Date(farFuture.getTime() + 3600000) },
        { status: 'CONFIRMED', startAt: tooClose, endAt: new Date(tooClose.getTime() + 3600000) },
      ],
    } as never);

    const res = await service.cancelSeries('series-1', customer);

    expect(res.cancelledCount).toBe(1);
    expect(res.skippedCount).toBe(1);
    expect(bookingLifecycleService.transitionInTx.mock.calls).toHaveLength(1);
    expect(eventEmitter.emit.mock.calls).toEqual([
      [AppEvents.BookingCancelled, { bookingId: 'bk-ok' }],
    ]);
  });

  it('gửi sự kiện xác nhận từng đơn sau khi transaction xác nhận chuỗi commit', async () => {
    prisma.recurringSeries.findUnique.mockResolvedValue({
      id: 'series-1',
      court: { venue: { ownerId: 'owner-1' } },
      bookings: [
        { id: 'bk-pending', status: 'PENDING', startAt: new Date('2026-12-01T11:00:00Z') },
        { id: 'bk-confirmed', status: 'CONFIRMED', startAt: new Date('2026-12-08T11:00:00Z') },
      ],
    } as never);
    prisma.recurringSeries.findUniqueOrThrow.mockResolvedValue({
      court: {
        id: 'court-1',
        name: 'Sân 1',
        sport: 'FOOTBALL',
        venue: { id: 'venue-1', name: 'Sân A', slug: 'san-a', address: 'A' },
      },
      bookings: [
        {
          status: 'CONFIRMED',
          startAt: new Date('2026-12-01T11:00:00Z'),
          endAt: new Date('2026-12-01T12:00:00Z'),
        },
        {
          status: 'CONFIRMED',
          startAt: new Date('2026-12-08T11:00:00Z'),
          endAt: new Date('2026-12-08T12:00:00Z'),
        },
      ],
      createdAt: new Date('2026-11-27T10:00:00Z'),
    } as never);
    let committed = false;
    prisma.$transaction.mockImplementation(async (fn) => {
      const result = await fn(prisma);
      expect(eventEmitter.emit.mock.calls).toHaveLength(0);
      committed = true;
      return result;
    });
    eventEmitter.emit.mockImplementation(() => {
      expect(committed).toBe(true);
      return true;
    });

    const result = await service.confirmSeries('series-1', {
      ...customer,
      id: 'owner-1',
      role: 'OWNER',
      ownerStatus: 'APPROVED',
    });
    expect(result.confirmedCount).toBe(1);
    expect(eventEmitter.emit.mock.calls).toEqual([
      [AppEvents.BookingConfirmed, { bookingId: 'bk-pending' }],
    ]);
  });

  it('không gửi email khi transaction xác nhận chuỗi rollback', async () => {
    prisma.recurringSeries.findUnique.mockResolvedValue({
      court: { venue: { ownerId: 'owner-1' } },
      bookings: [
        { id: 'bk-pending', status: 'PENDING', startAt: new Date('2026-12-01T11:00:00Z') },
      ],
    } as never);
    bookingLifecycleService.transitionInTx.mockRejectedValue(new Error('transaction failed'));
    await expect(
      service.confirmSeries('series-1', {
        ...customer,
        id: 'owner-1',
        role: 'OWNER',
        ownerStatus: 'APPROVED',
      }),
    ).rejects.toThrow('transaction failed');
    expect(eventEmitter.emit.mock.calls).toHaveLength(0);
  });
});
