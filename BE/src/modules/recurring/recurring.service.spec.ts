import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { mockDeep, type DeepMockProxy } from 'jest-mock-extended';
import type { AuthUser } from '@sango/shared';
import { AppEvents } from '../../common/events/app-events';
import { AppException } from '../../common/exceptions/app.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { BookingLifecycleService } from '../booking-lifecycle/booking-lifecycle.service';
import { BookingsService } from '../bookings/bookings.service';
import { SlotLockService } from '../bookings/slot-lock.service';
import { PaymentsService } from '../payments/payments.service';
import { PricingService } from '../pricing/pricing.service';
import { OwnerPaymentSettingsService } from '../stats/owner-payment-settings.service';
import { toRecurringSeriesDto } from './recurring.mapper';
import { RecurringService } from './recurring.service';

describe('RecurringService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let bookingsService: jest.Mocked<BookingsService>;
  let slotLockService: jest.Mocked<SlotLockService>;
  let pricingService: jest.Mocked<PricingService>;
  let bookingLifecycleService: jest.Mocked<BookingLifecycleService>;
  let eventEmitter: jest.Mocked<EventEmitter2>;
  let paymentsService: jest.Mocked<PaymentsService>;
  const getTransfer = jest.fn();
  let service: RecurringService;

  const customer: AuthUser = {
    id: 'cust-1',
    email: 'c@sango.vn',
    fullName: 'Khách',
    role: 'CUSTOMER',
    ownerStatus: 'NONE',
  };

  const owner: AuthUser = {
    id: 'owner-1',
    email: 'o@sango.vn',
    fullName: 'Chủ sân',
    role: 'OWNER',
    ownerStatus: 'APPROVED',
  };

  const defaultOpeningHours = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
    dayOfWeek,
    isClosed: false,
    openMinute: 360,
    closeMinute: 1380,
  }));

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-28T03:00:00.000Z'));
    prisma = mockDeep<PrismaService>();
    prisma.$transaction.mockImplementation((fn) => fn(prisma));
    prisma.openingHour.findMany.mockResolvedValue(defaultOpeningHours as never);
    prisma.maintenanceBlock.findMany.mockResolvedValue([] as never);
    prisma.slotLock.findMany.mockResolvedValue([] as never);
    prisma.priceRule.findMany.mockResolvedValue([] as never);
    prisma.bookingHold.findMany.mockResolvedValue([] as never);
    prisma.bookingPayment.findMany.mockResolvedValue([] as never);
    prisma.bookingPayment.findFirst.mockResolvedValue(null);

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
    paymentsService = {
      quote: jest.fn(),
      claim: jest.fn(),
      requiresVerification: jest.fn().mockResolvedValue(false),
      keepsHold: jest.fn().mockResolvedValue(false),
    } as unknown as jest.Mocked<PaymentsService>;
    getTransfer.mockReset().mockResolvedValue(null);

    service = new RecurringService(
      prisma,
      bookingsService,
      slotLockService,
      pricingService,
      bookingLifecycleService,
      eventEmitter,
      { get: getTransfer } as unknown as OwnerPaymentSettingsService,
      paymentsService,
    );
  });

  afterEach(() => jest.useRealTimers());

  describe('batch preview & hold visibility', () => {
    it('batch-fetches preview without FOR UPDATE and excludes caller own active holds', async () => {
      prisma.court.findUnique.mockResolvedValue({
        id: 'court-1',
        name: 'Sân 1',
        sport: 'FOOTBALL',
        basePricePerHour: 150_000,
        venueId: 'venue-1',
        isActive: true,
        venue: {
          id: 'venue-1',
          name: 'Cụm sân A',
          slug: 'cum-a',
          status: 'ACTIVE',
          ownerId: 'owner-1',
        },
      } as never);
      prisma.slotLock.findMany.mockResolvedValue([
        {
          startAt: new Date('2026-12-01T11:00:00.000Z'),
          bookingId: null,
          holdId: 'hold-mine',
          expiresAt: new Date('2026-11-28T03:10:00.000Z'),
          hold: { userId: 'cust-1' },
        },
        {
          startAt: new Date('2026-12-08T11:00:00.000Z'),
          bookingId: null,
          holdId: 'hold-other',
          expiresAt: new Date('2026-11-28T03:10:00.000Z'),
          hold: { userId: 'cust-2' },
        },
      ] as never);

      const res = await service.preview('cust-1', {
        courtId: 'court-1',
        firstDate: '2026-12-01',
        startMinute: 1080,
        slotCount: 1,
        weeks: 2,
      });

      expect(res.items[0]).toMatchObject({ date: '2026-12-01', available: true, price: 150_000 });
      expect(res.items[1]).toMatchObject({
        date: '2026-12-08',
        available: false,
        reason: 'BOOKED',
      });
      expect(bookingsService.assertSlotsBookable.mock.calls).toHaveLength(0);
      expect(prisma.$queryRaw.mock.calls).toHaveLength(0);
      expect(prisma.slotLock.findMany.mock.calls).toHaveLength(1);
    });
  });

  describe('recurring payment & holds', () => {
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
      hold: null,
    };

    beforeEach(() => {
      prisma.court.findUnique.mockResolvedValue({
        id: 'court-1',
        name: 'Sân 1',
        sport: 'FOOTBALL',
        basePricePerHour: 150_000,
        venueId: 'venue-1',
        isActive: true,
        venue: {
          id: 'venue-1',
          name: 'Cụm sân A',
          slug: 'cum-a',
          status: 'ACTIVE',
          ownerId: 'owner-1',
        },
      } as never);
    });

    it('returns the venue transfer settings and prices only the available dates', async () => {
      const transfer = { accountNumber: '001234', bankName: 'ACB', qrImageDataUrl: null };
      getTransfer.mockResolvedValue(transfer);
      prisma.slotLock.findMany.mockResolvedValueOnce([conflict] as never);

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

    it('creates 10-min recurring holds and embeds holdIds in checkoutRequest for automatic payment', async () => {
      const transfer = { accountNumber: '001234', bankName: 'ACB', qrImageDataUrl: null };
      getTransfer.mockResolvedValue(transfer);
      paymentsService.requiresVerification.mockResolvedValueOnce(true);
      prisma.bookingHold.create
        .mockResolvedValueOnce({ id: 'auto-hold-1' } as never)
        .mockResolvedValueOnce({ id: 'auto-hold-2' } as never);
      paymentsService.quote.mockResolvedValueOnce({
        code: 'SGAUTO1',
        status: 'PENDING',
        expiresAt: '2026-11-28T03:10:00.000Z',
        payload: 'qr',
        automatic: true,
      } as never);

      await service.payment(customer.id, {
        ...input,
        contact: { contactPhone: '0901234567' },
      });

      expect(paymentsService.quote.mock.calls[0]?.[0]).toBe(prisma);
      expect(paymentsService.quote.mock.calls[0]?.[1]).toMatchObject({
        checkoutRequest: {
          kind: 'recurring',
          input: {
            holdIds: ['auto-hold-1', 'auto-hold-2'],
            expectedDates: ['2026-12-01', '2026-12-08'],
          },
        },
      });
    });

    it('returns no transfer account when none is configured', async () => {
      await expect(service.payment(customer.id, input)).resolves.toMatchObject({
        transfer: null,
        totalPrice: 300_000,
      });
    });

    it('holds each reviewed date and deletes prior unprotected holds while respecting keepsHold', async () => {
      prisma.bookingHold.findMany.mockResolvedValueOnce([
        { id: 'old-unprotected', courtId: 'court-2' },
        { id: 'old-protected', courtId: 'court-3' },
      ] as never);
      paymentsService.keepsHold.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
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
      expect(prisma.bookingHold.deleteMany.mock.calls).toContainEqual([
        { where: { id: { in: ['old-unprotected'] }, userId: 'cust-1' } },
      ]);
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
      expect(eventEmitter.emit.mock.calls).toHaveLength(0);
    });

    it('allows customer-unchecked subset of available dates in create() when expectedDates is provided', async () => {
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
        createdAt: new Date('2026-11-28T03:00:00.000Z'),
        court: {
          id: 'court-1',
          name: 'Sân 1',
          sport: 'FOOTBALL',
          venue: {
            id: 'venue-1',
            name: 'Sân A',
            slug: 'san-a',
            address: '123 A',
            ownerId: 'owner-1',
          },
        },
        bookings: [],
      } as never);
      prisma.booking.findMany.mockResolvedValue([
        {
          id: 'b1',
          code: 'SG1',
          status: 'PENDING',
          startAt: new Date('2026-12-01T11:00:00Z'),
          endAt: new Date('2026-12-01T12:00:00Z'),
          totalPrice: 150_000,
          priceBreakdown: [],
          contactPhone: '0901234567',
          note: null,
          cancelReason: null,
          rejectReason: null,
          recurringSeriesId: 'series-1',
          createdAt: new Date('2026-11-28T03:00:00Z'),
          court: {
            id: 'court-1',
            name: 'Sân 1',
            sport: 'FOOTBALL',
            venue: { id: 'venue-1', name: 'Sân A', slug: 'san-a', address: '123 A' },
          },
          customer: { id: 'cust-1', fullName: 'Khách', phone: '0901234567' },
        },
        {
          id: 'b2',
          code: 'SG2',
          status: 'PENDING',
          startAt: new Date('2026-12-15T11:00:00Z'),
          endAt: new Date('2026-12-15T12:00:00Z'),
          totalPrice: 150_000,
          priceBreakdown: [],
          contactPhone: '0901234567',
          note: null,
          cancelReason: null,
          rejectReason: null,
          recurringSeriesId: 'series-1',
          createdAt: new Date('2026-11-28T03:00:00Z'),
          court: {
            id: 'court-1',
            name: 'Sân 1',
            sport: 'FOOTBALL',
            venue: { id: 'venue-1', name: 'Sân A', slug: 'san-a', address: '123 A' },
          },
          customer: { id: 'cust-1', fullName: 'Khách', phone: '0901234567' },
        },
      ] as never);

      // All 3 weeks are available, customer unchecked week 2 (2026-12-08)
      const res = await service.create('cust-1', {
        ...input,
        weeks: 3,
        skipConflicts: true,
        contactPhone: '0901234567',
        expectedDates: ['2026-12-01', '2026-12-15'],
        expectedTotalPrice: 300_000,
      });

      expect(res.skippedDates).toEqual(['2026-12-08']);
      expect(bookingsService.createBookingInTx.mock.calls).toHaveLength(2);
    });

    it('rejects create() with skipConflicts=true when fewer than 2 available dates remain', async () => {
      prisma.slotLock.findMany.mockResolvedValueOnce([conflict] as never);

      await expect(
        service.create('cust-1', {
          ...input,
          skipConflicts: true,
          contactPhone: '0901234567',
        }),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'SLOT_UNAVAILABLE' },
      });
    });

    it('retries create() on Booking.code P2002 collision instead of throwing SLOT_ALREADY_BOOKED', async () => {
      const codeCollision = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '6.0.0',
        meta: { target: ['code'] },
      });
      prisma.recurringSeries.create.mockResolvedValue({ id: 'series-1' } as never);
      bookingsService.createBookingInTx
        .mockRejectedValueOnce(codeCollision)
        .mockResolvedValue({ id: 'bk-new' });
      prisma.recurringSeries.findUniqueOrThrow.mockResolvedValue({
        id: 'series-1',
        customerId: 'cust-1',
        courtId: 'court-1',
        dayOfWeek: 2,
        startMinute: 1080,
        slotCount: 1,
        firstDate: '2026-12-01',
        weeks: 2,
        status: 'ACTIVE',
        createdAt: new Date('2026-11-28T03:00:00.000Z'),
        court: {
          id: 'court-1',
          name: 'Sân 1',
          sport: 'FOOTBALL',
          venue: {
            id: 'venue-1',
            name: 'Sân A',
            slug: 'san-a',
            address: '123 A',
            ownerId: 'owner-1',
          },
        },
        bookings: [],
      } as never);
      prisma.booking.findMany.mockResolvedValue([] as never);

      const res = await service.create('cust-1', {
        ...input,
        contactPhone: '0901234567',
      });

      expect(res.series.id).toBe('series-1');
      expect(prisma.$transaction.mock.calls).toHaveLength(2);
    });

    it('blocks transfer details for a conflict without skipping or no available date', async () => {
      prisma.slotLock.findMany.mockResolvedValueOnce([conflict] as never);
      await expect(service.payment(customer.id, input)).rejects.toMatchObject({
        status: 409,
        response: { code: 'SLOT_ALREADY_BOOKED' },
      });

      prisma.slotLock.findMany.mockResolvedValueOnce([
        {
          startAt: new Date('2026-12-01T11:00:00.000Z'),
          bookingId: 'bk-1',
          holdId: null,
          expiresAt: null,
          hold: null,
        },
        conflict,
      ] as never);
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
      prisma.slotLock.findMany.mockResolvedValueOnce([conflict] as never);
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
      basePricePerHour: 150_000,
      venueId: 'venue-1',
      isActive: true,
      venue: { id: 'venue-1', status: 'ACTIVE', ownerId: 'owner-1' },
    } as never);

    prisma.slotLock.findMany.mockResolvedValueOnce([
      {
        startAt: new Date('2026-12-08T11:00:00.000Z'),
        bookingId: 'bk-existing',
        holdId: null,
        expiresAt: null,
        hold: null,
      },
    ] as never);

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
      basePricePerHour: 150_000,
      venueId: 'venue-1',
      isActive: true,
      venue: { id: 'venue-1', status: 'ACTIVE', ownerId: 'owner-1' },
    } as never);

    prisma.slotLock.findMany.mockResolvedValueOnce([
      {
        startAt: new Date('2026-12-08T11:00:00.000Z'),
        bookingId: 'bk-existing',
        holdId: null,
        expiresAt: null,
        hold: null,
      },
    ] as never);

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
          id: 'bk-1',
          code: 'SG1',
          totalPrice: 150_000,
          status: 'PENDING',
          startAt: new Date('2026-12-01T11:00:00Z'),
          endAt: new Date('2026-12-01T12:00:00Z'),
          payment: null,
        },
        {
          id: 'bk-2',
          code: 'SG2',
          totalPrice: 150_000,
          status: 'PENDING',
          startAt: new Date('2026-12-15T11:00:00Z'),
          endAt: new Date('2026-12-15T12:00:00Z'),
          payment: null,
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

  it('hủy chuỗi giữ ACTIVE khi còn buổi CONFIRMED tương lai không hủy được và chỉ phát 1 sự kiện RecurringCancelled', async () => {
    const farFuture = new Date(Date.now() + 24 * 3600_000);
    const tooClose = new Date(Date.now() + 30 * 60_000); // 30p < cancelBeforeHours=2

    prisma.recurringSeries.findUnique.mockResolvedValue({
      id: 'series-1',
      customerId: 'cust-1',
      status: 'ACTIVE',
      bookings: [
        {
          id: 'bk-ok',
          status: 'CONFIRMED',
          startAt: farFuture,
          cancelBeforeHours: 2,
          payment: null,
          court: { venue: { cancelBeforeHours: 2 } },
        },
        {
          id: 'bk-late',
          status: 'CONFIRMED',
          startAt: tooClose,
          cancelBeforeHours: 2,
          payment: null,
          court: { venue: { cancelBeforeHours: 2 } },
        },
      ],
    } as never);
    prisma.booking.count.mockResolvedValueOnce(1);
    prisma.recurringSeries.findUniqueOrThrow.mockResolvedValue({
      id: 'series-1',
      customerId: 'cust-1',
      courtId: 'court-1',
      dayOfWeek: 2,
      startMinute: 1080,
      slotCount: 1,
      firstDate: '2026-12-01',
      weeks: 2,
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
          id: 'bk-ok',
          code: 'SG1',
          totalPrice: 150_000,
          status: 'CANCELLED',
          startAt: farFuture,
          endAt: new Date(farFuture.getTime() + 3600000),
          payment: null,
        },
        {
          id: 'bk-late',
          code: 'SG2',
          totalPrice: 150_000,
          status: 'CONFIRMED',
          startAt: tooClose,
          endAt: new Date(tooClose.getTime() + 3600000),
          payment: null,
        },
      ],
    } as never);

    const res = await service.cancelSeries('series-1', customer);

    expect(res.cancelledCount).toBe(1);
    expect(res.skippedCount).toBe(1);
    expect(res.series.status).toBe('ACTIVE');
    expect(prisma.recurringSeries.update.mock.calls).toHaveLength(0);
    expect(bookingLifecycleService.transitionInTx.mock.calls).toHaveLength(1);
    expect(eventEmitter.emit.mock.calls).toEqual([
      [AppEvents.RecurringCancelled, { seriesId: 'series-1', count: 1 }],
    ]);
  });

  it('xác nhận chuỗi kiểm tra status ACTIVE, bỏ qua đơn đổi trạng thái đồng thời và chỉ phát 1 sự kiện RecurringConfirmed', async () => {
    prisma.recurringSeries.findUnique.mockResolvedValue({
      id: 'series-1',
      status: 'ACTIVE',
      court: { venue: { ownerId: 'owner-1' } },
      bookings: [
        { id: 'bk-raced', status: 'PENDING', startAt: new Date('2026-12-01T11:00:00Z') },
        { id: 'bk-pending', status: 'PENDING', startAt: new Date('2026-12-08T11:00:00Z') },
      ],
    } as never);
    bookingLifecycleService.transitionInTx
      .mockRejectedValueOnce(new AppException(409, 'INVALID_STATUS_TRANSITION', 'Đã đổi'))
      .mockResolvedValueOnce({} as never);
    prisma.recurringSeries.findUniqueOrThrow.mockResolvedValue({
      id: 'series-1',
      customerId: 'cust-1',
      courtId: 'court-1',
      dayOfWeek: 2,
      startMinute: 1080,
      slotCount: 1,
      firstDate: '2026-12-01',
      weeks: 2,
      status: 'ACTIVE',
      court: {
        id: 'court-1',
        name: 'Sân 1',
        sport: 'FOOTBALL',
        venue: { id: 'venue-1', name: 'Sân A', slug: 'san-a', address: 'A', ownerId: 'owner-1' },
      },
      bookings: [
        {
          id: 'bk-raced',
          code: 'SG1',
          totalPrice: 150_000,
          status: 'CANCELLED',
          startAt: new Date('2026-12-01T11:00:00Z'),
          endAt: new Date('2026-12-01T12:00:00Z'),
          payment: null,
        },
        {
          id: 'bk-pending',
          code: 'SG2',
          totalPrice: 150_000,
          status: 'CONFIRMED',
          startAt: new Date('2026-12-08T11:00:00Z'),
          endAt: new Date('2026-12-08T12:00:00Z'),
          payment: null,
        },
      ],
      createdAt: new Date('2026-11-27T10:00:00Z'),
    } as never);

    const result = await service.confirmSeries('series-1', owner);
    expect(result.confirmedCount).toBe(1);
    expect(eventEmitter.emit.mock.calls).toEqual([
      [AppEvents.RecurringConfirmed, { seriesId: 'series-1', count: 1 }],
    ]);
  });

  it('từ chối xác nhận chuỗi đã bị CANCELLED', async () => {
    prisma.recurringSeries.findUnique.mockResolvedValue({
      id: 'series-1',
      status: 'CANCELLED',
      court: { venue: { ownerId: 'owner-1' } },
      bookings: [],
    } as never);

    await expect(service.confirmSeries('series-1', owner)).rejects.toMatchObject({
      status: 409,
      response: { code: 'INVALID_STATUS_TRANSITION' },
    });
  });

  it('không gửi email khi transaction xác nhận chuỗi rollback vì lỗi bất ngờ', async () => {
    prisma.recurringSeries.findUnique.mockResolvedValue({
      id: 'series-1',
      status: 'ACTIVE',
      court: { venue: { ownerId: 'owner-1' } },
      bookings: [
        { id: 'bk-pending', status: 'PENDING', startAt: new Date('2026-12-01T11:00:00Z') },
      ],
    } as never);
    bookingLifecycleService.transitionInTx.mockRejectedValue(new Error('transaction failed'));
    await expect(service.confirmSeries('series-1', owner)).rejects.toThrow('transaction failed');
    expect(eventEmitter.emit.mock.calls).toHaveLength(0);
  });

  it('toRecurringSeriesDto không rò rỉ payment/transactionId trên series.bookings[]', () => {
    const dto = toRecurringSeriesDto({
      id: 's1',
      customerId: 'cust-1',
      courtId: 'court-1',
      dayOfWeek: 2,
      startMinute: 1080,
      slotCount: 1,
      firstDate: '2026-12-01',
      weeks: 1,
      status: 'ACTIVE',
      createdAt: new Date('2026-11-28T03:00:00Z'),
      court: {
        id: 'court-1',
        name: 'Sân 1',
        sport: 'FOOTBALL',
        venue: { id: 'v1', name: 'V1', slug: 'v1', address: 'Addr', ownerId: 'owner-1' },
      },
      bookings: [
        {
          id: 'b1',
          code: 'SG1',
          startAt: new Date('2026-12-01T11:00:00Z'),
          endAt: new Date('2026-12-01T12:00:00Z'),
          totalPrice: 150_000,
          status: 'PENDING',
          payment: {
            code: 'PAY1',
            expiresAt: new Date('2026-11-28T03:10:00Z'),
            verificationEnabled: true,
            transactionId: 'secret-tx-123',
            paidAt: new Date('2026-11-28T03:01:00Z'),
            completionFailedAt: null,
          },
        },
      ],
    });
    expect(dto.bookings[0]).toEqual({
      id: 'b1',
      code: 'SG1',
      startAt: '2026-12-01T11:00:00.000Z',
      endAt: '2026-12-01T12:00:00.000Z',
      totalPrice: 150_000,
      status: 'PENDING',
    });
    expect('payment' in dto.bookings[0]).toBe(false);
  });

  it('chặn đặt lịch cố định vượt quá 60 ngày hoặc vượt giới hạn lịch chờ xác nhận chưa thanh toán', async () => {
    prisma.court.findUnique.mockResolvedValue({
      id: 'court-1',
      name: 'Sân 1',
      sport: 'FOOTBALL',
      isActive: true,
      basePricePerHour: 150_000,
      venueId: 'venue-1',
      venue: { name: 'V1', slug: 'v1', status: 'ACTIVE', ownerId: 'owner-1' },
    } as never);

    // 1. firstDate > 60 ngày kể từ 2026-11-28 -> 409 SLOT_UNAVAILABLE
    await expect(
      service.preview(customer.id, {
        courtId: 'court-1',
        firstDate: '2027-04-01',
        startMinute: 480,
        slotCount: 1,
        weeks: 2,
      }),
    ).rejects.toMatchObject({ status: 409, response: { code: 'SLOT_UNAVAILABLE' } });

    // 2. Khách đã có 2 chuỗi chờ xác nhận -> 409 CONFLICT
    prisma.booking.count.mockResolvedValueOnce(6);
    prisma.recurringSeries.count.mockResolvedValueOnce(2);

    await expect(
      service.create(customer.id, {
        courtId: 'court-1',
        firstDate: '2026-12-01',
        startMinute: 480,
        slotCount: 1,
        weeks: 2,
        skipConflicts: false,
        contactPhone: '0901234567',
      }),
    ).rejects.toMatchObject({ status: 409, response: { code: 'CONFLICT' } });
  });
});
