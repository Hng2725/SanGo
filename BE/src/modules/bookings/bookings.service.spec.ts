import { Test } from '@nestjs/testing';
import { HttpStatus } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PaymentsService } from '../payments/payments.service';
import { BookingsService } from './bookings.service';
import { SlotLockService } from './slot-lock.service';
import { PrismaService } from '../../prisma/prisma.service';
import { PricingService } from '../pricing/pricing.service';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { AppException } from '../../common/exceptions/app.exception';
import { Prisma } from '@prisma/client';

// --- Helpers ---
const mockCourtActive = {
  id: 'court-1',
  venueId: 'venue-1',
  sport: 'BADMINTON' as const,
  isActive: true,
  venue: {
    id: 'venue-1',
    status: 'ACTIVE' as const,
    ownerId: 'owner-1',
    cancelBeforeHours: 4,
    owner: { status: 'ACTIVE' as const, ownerStatus: 'APPROVED' as const },
  },
};
const mockOpeningHours = [
  // Thursday dayOfWeek=4, 06:00-22:00
  {
    id: '1',
    venueId: 'venue-1',
    dayOfWeek: 4,
    isClosed: false,
    openMinute: 360,
    closeMinute: 1320,
  },
];
const mockQuote = {
  total: 150000,
  breakdown: [
    {
      startAt: '2030-11-28T04:00:00.000Z',
      endAt: '2030-11-28T05:00:00.000Z',
      price: 150000,
      label: null,
    },
  ],
};
// 2030-11-28 is a Thursday; 11:00 VN = 04:00 UTC
const makeInput = (overrides = {}) => ({
  courtId: 'court-1',
  startAt: '2030-11-28T04:00:00.000Z',
  endAt: '2030-11-28T05:00:00.000Z',
  contactPhone: '0901234567',
  ...overrides,
});

describe('BookingsService', () => {
  let service: BookingsService;
  let prisma: Record<string, unknown>;
  let slotLockService: Record<string, jest.Mock>;
  let pricingService: Record<string, jest.Mock>;
  let maintenanceService: Record<string, jest.Mock>;
  let eventEmitter: Record<string, jest.Mock>;
  let paymentsService: Record<string, jest.Mock>;

  const txMock: Record<string, unknown> = {};

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(new Date('2030-11-20T00:00:00.000Z'));

    // Build tx mock
    txMock.$queryRaw = jest.fn().mockResolvedValue([{ id: 'court-1' }]);
    txMock.court = { findUnique: jest.fn().mockResolvedValue(mockCourtActive) };
    txMock.openingHour = { findMany: jest.fn().mockResolvedValue(mockOpeningHours) };
    txMock.booking = {
      create: jest.fn().mockResolvedValue({ id: 'booking-1', code: 'SG2611260001' }),
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      update: jest.fn().mockResolvedValue({ id: 'booking-1' }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    };
    txMock.bookingHold = { findUnique: jest.fn(), deleteMany: jest.fn(), delete: jest.fn() };
    txMock.slotLock = {
      updateMany: jest.fn(),
      createMany: jest.fn(),
      findFirst: jest.fn().mockResolvedValue(null),
    };

    slotLockService = {
      lockForBooking: jest.fn().mockResolvedValue(undefined),
      purgeExpiredHoldLocks: jest.fn().mockResolvedValue(undefined),
      releaseBooking: jest.fn().mockResolvedValue(undefined),
      findLocked: jest.fn().mockResolvedValue([]),
    };

    pricingService = {
      quote: jest.fn().mockResolvedValue(mockQuote),
      getCourtPricing: jest.fn(),
    };

    maintenanceService = {
      findOverlapping: jest.fn().mockResolvedValue([]),
    };

    eventEmitter = {
      emit: jest.fn(),
    };

    paymentsService = {
      claim: jest.fn().mockResolvedValue({ verifiedPaid: false }),
      requiresVerification: jest.fn().mockResolvedValue(false),
      isPaid: jest.fn().mockResolvedValue(false),
    };

    const mockBookingWithRelations = {
      id: 'booking-1',
      code: 'SG2611260001',
      status: 'PENDING',
      startAt: new Date('2030-11-28T04:00:00.000Z'),
      endAt: new Date('2030-11-28T05:00:00.000Z'),
      totalPrice: 150000,
      priceBreakdown: mockQuote.breakdown,
      contactPhone: '0901234567',
      note: null,
      cancelReason: null,
      rejectReason: null,
      recurringSeriesId: null,
      refundStatus: 'NONE',
      refundAmount: 0,
      refundedAt: null,
      refundNote: null,
      isWalkIn: false,
      walkInCustomerName: null,
      createdAt: new Date('2030-11-28T03:00:00.000Z'),
      court: {
        id: 'court-1',
        name: 'Sân 1',
        sport: 'BADMINTON',
        venue: { id: 'venue-1', name: 'Cụm sân A', slug: 'cum-san-a', address: '123 ABC' },
      },
      customer: { id: 'cust-1', fullName: 'Nguyễn Văn A', phone: '0901234567' },
    };

    prisma = {
      $transaction: jest
        .fn()
        .mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => fn(txMock)),
      booking: {
        findUniqueOrThrow: jest.fn().mockResolvedValue(mockBookingWithRelations),
      },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        BookingsService,
        { provide: PrismaService, useValue: prisma },
        { provide: SlotLockService, useValue: slotLockService },
        { provide: PricingService, useValue: pricingService },
        { provide: MaintenanceService, useValue: maintenanceService },
        { provide: EventEmitter2, useValue: eventEmitter },
        { provide: PaymentsService, useValue: paymentsService },
      ],
    }).compile();

    service = moduleRef.get(BookingsService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should create a booking successfully and snapshot cancelBeforeHours & sportSnapshot', async () => {
    const result = await service.createBooking('cust-1', makeInput());
    expect(result.id).toBe('booking-1');
    expect(result.status).toBe('PENDING');
    expect(
      ((txMock.booking as { create: jest.Mock }).create.mock.calls as Array<[unknown]>)[0]?.[0],
    ).toMatchObject({
      data: {
        status: 'PENDING',
        cancelBeforeHours: 4,
        sportSnapshot: 'BADMINTON',
      },
    });
    expect(eventEmitter.emit).toHaveBeenCalledWith('booking.created', { bookingId: 'booking-1' });
  });

  it('rejects booking when venue owner is LOCKED or unapproved', async () => {
    (txMock.court as { findUnique: jest.Mock }).findUnique.mockResolvedValue({
      ...mockCourtActive,
      venue: {
        ...mockCourtActive.venue,
        owner: { status: 'LOCKED', ownerStatus: 'APPROVED' },
      },
    });
    await expect(service.createBooking('cust-1', makeInput())).rejects.toMatchObject({
      status: HttpStatus.NOT_FOUND,
    });
  });

  it('creates CONFIRMED booking with fallback lock when paymentCode is verified paid and hold already expired/purged', async () => {
    paymentsService.claim.mockResolvedValue({ verifiedPaid: true });
    (txMock.bookingHold as { findUnique: jest.Mock }).findUnique.mockResolvedValue(null);

    await service.createBooking(
      'cust-1',
      makeInput({ holdId: 'hold-purged', paymentCode: 'SGA1B2C3D4E5F60718' }),
    );
    expect(
      ((txMock.booking as { create: jest.Mock }).create.mock.calls as Array<[unknown]>)[0]?.[0],
    ).toMatchObject({
      data: {
        status: 'CONFIRMED',
        confirmedAt: new Date('2030-11-20T00:00:00.000Z'),
      },
    });
    expect(slotLockService.purgeExpiredHoldLocks).toHaveBeenCalled();
    expect(slotLockService.lockForBooking).toHaveBeenCalled();
  });

  it('enforces anti-spam cap on concurrent PENDING bookings and 60-day advance horizon', async () => {
    (txMock.booking as { count: jest.Mock }).count.mockResolvedValueOnce(5);
    await expect(service.createBooking('cust-1', makeInput())).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: 'CONFLICT' },
    });

    // > 60 days ahead (2031-02-27 is a Thursday, ~99 days after 2030-11-20)
    await expect(
      service.createBooking(
        'cust-1',
        makeInput({
          startAt: '2031-02-27T04:00:00.000Z',
          endAt: '2031-02-27T05:00:00.000Z',
        }),
      ),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: 'SLOT_UNAVAILABLE' },
    });
  });

  it('creates a walk-in booking for owner with CONFIRMED status and walkIn flags', async () => {
    const result = await service.createWalkInBooking('owner-1', {
      courtId: 'court-1',
      startAt: '2030-11-28T04:00:00.000Z',
      endAt: '2030-11-28T05:00:00.000Z',
      customerName: 'Khách vãng lai',
      contactPhone: '0901234567',
    });
    expect(result.id).toBe('booking-1');
    expect(
      ((txMock.booking as { create: jest.Mock }).create.mock.calls as Array<[unknown]>)[0]?.[0],
    ).toMatchObject({
      data: {
        status: 'CONFIRMED',
        isWalkIn: true,
        walkInCustomerName: 'Khách vãng lai',
        customerId: 'owner-1',
      },
    });
  });

  it('rejects walk-in booking from non-owner with 403 FORBIDDEN', async () => {
    await expect(
      service.createWalkInBooking('other-owner', {
        courtId: 'court-1',
        startAt: '2030-11-28T04:00:00.000Z',
        endAt: '2030-11-28T05:00:00.000Z',
        customerName: 'Khách vãng lai',
        contactPhone: '0901234567',
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.FORBIDDEN,
    });
  });

  it('reschedules a same-price CONFIRMED booking for CUSTOMER inside cancelBeforeHours', async () => {
    (txMock.booking as { findUnique: jest.Mock }).findUnique
      .mockResolvedValueOnce({ id: 'booking-1', courtId: 'court-1' })
      .mockResolvedValueOnce({
        id: 'booking-1',
        customerId: 'cust-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        totalPrice: 150_000,
        cancelBeforeHours: 2,
        payment: null,
        startAt: new Date('2030-11-28T04:00:00.000Z'),
        endAt: new Date('2030-11-28T05:00:00.000Z'),
        court: {
          id: 'court-1',
          venueId: 'venue-1',
          sport: 'BADMINTON',
          venue: { ownerId: 'owner-1' },
        },
      });

    const actor = {
      id: 'cust-1',
      email: 'cust@test.com',
      fullName: 'Cust',
      role: 'CUSTOMER' as const,
      ownerStatus: 'NONE' as const,
    };
    await service.rescheduleBooking('booking-1', actor, {
      startAt: '2030-11-28T06:00:00.000Z',
      endAt: '2030-11-28T07:00:00.000Z',
    });

    expect(slotLockService.releaseBooking).toHaveBeenCalledWith(txMock, 'booking-1');
    expect(slotLockService.lockForBooking).toHaveBeenCalledWith(
      txMock,
      expect.objectContaining({
        courtId: 'court-1',
        bookingId: 'booking-1',
        startAt: new Date('2030-11-28T06:00:00.000Z'),
        endAt: new Date('2030-11-28T07:00:00.000Z'),
      }),
    );
    const updateArg = (
      (txMock.booking as { updateMany: jest.Mock }).updateMany.mock.calls as Array<
        [{ where: { id: string; status: string }; data: Record<string, unknown> }]
      >
    )[0]?.[0];
    expect(updateArg?.where).toEqual({ id: 'booking-1', status: 'CONFIRMED' });
    expect(updateArg?.data).not.toHaveProperty('paymentCode');
  });

  it('rejects no-op reschedule to exact same court and time with 400 VALIDATION_ERROR', async () => {
    (txMock.booking as { findUnique: jest.Mock }).findUnique
      .mockResolvedValueOnce({ id: 'booking-1', courtId: 'court-1' })
      .mockResolvedValueOnce({
        id: 'booking-1',
        customerId: 'cust-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        totalPrice: 150_000,
        cancelBeforeHours: 2,
        payment: null,
        startAt: new Date('2030-11-28T04:00:00.000Z'),
        endAt: new Date('2030-11-28T05:00:00.000Z'),
        court: {
          id: 'court-1',
          venueId: 'venue-1',
          sport: 'BADMINTON',
          venue: { ownerId: 'owner-1' },
        },
      });

    await expect(
      service.rescheduleBooking(
        'booking-1',
        {
          id: 'cust-1',
          email: 'cust@test.com',
          fullName: 'Cust',
          role: 'CUSTOMER',
          ownerStatus: 'NONE',
        },
        {
          startAt: '2030-11-28T04:00:00.000Z',
          endAt: '2030-11-28T05:00:00.000Z',
        },
      ),
    ).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      response: { code: 'VALIDATION_ERROR' },
    });
  });

  it('blocks CUSTOMER from rescheduling CONFIRMED booking past cancelBeforeHours deadline', async () => {
    // Current system time is 2030-11-20T00:00:00Z; booking starts in 1h (< cancelBeforeHours = 2h)
    (txMock.booking as { findUnique: jest.Mock }).findUnique
      .mockResolvedValueOnce({ id: 'booking-1', courtId: 'court-1' })
      .mockResolvedValueOnce({
        id: 'booking-1',
        customerId: 'cust-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        totalPrice: 150_000,
        cancelBeforeHours: 2,
        payment: null,
        startAt: new Date('2030-11-20T01:00:00.000Z'),
        endAt: new Date('2030-11-20T02:00:00.000Z'),
        court: {
          id: 'court-1',
          venueId: 'venue-1',
          sport: 'BADMINTON',
          venue: { ownerId: 'owner-1' },
        },
      });

    await expect(
      service.rescheduleBooking(
        'booking-1',
        {
          id: 'cust-1',
          email: 'cust@test.com',
          fullName: 'Cust',
          role: 'CUSTOMER',
          ownerStatus: 'NONE',
        },
        {
          startAt: '2030-11-28T06:00:00.000Z',
          endAt: '2030-11-28T07:00:00.000Z',
        },
      ),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: 'CANCELLATION_NOT_ALLOWED' },
    });
    expect(slotLockService.releaseBooking).not.toHaveBeenCalled();
  });

  it('blocks CUSTOMER from rescheduling CONFIRMED booking to a different price (higher or lower)', async () => {
    (txMock.booking as { findUnique: jest.Mock }).findUnique
      .mockResolvedValueOnce({ id: 'booking-1', courtId: 'court-1' })
      .mockResolvedValueOnce({
        id: 'booking-1',
        customerId: 'cust-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        totalPrice: 150_000,
        cancelBeforeHours: 2,
        payment: null,
        startAt: new Date('2030-11-28T04:00:00.000Z'),
        endAt: new Date('2030-11-28T05:00:00.000Z'),
        court: {
          id: 'court-1',
          venueId: 'venue-1',
          sport: 'BADMINTON',
          venue: { ownerId: 'owner-1' },
        },
      });
    pricingService.quote.mockResolvedValueOnce({
      total: 300_000,
      breakdown: [
        {
          startAt: '2030-11-28T06:00:00.000Z',
          endAt: '2030-11-28T07:00:00.000Z',
          price: 300_000,
          label: 'Giờ vàng',
        },
      ],
    });

    await expect(
      service.rescheduleBooking(
        'booking-1',
        {
          id: 'cust-1',
          email: 'cust@test.com',
          fullName: 'Cust',
          role: 'CUSTOMER',
          ownerStatus: 'NONE',
        },
        {
          startAt: '2030-11-28T06:00:00.000Z',
          endAt: '2030-11-28T07:00:00.000Z',
        },
      ),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: 'CONFLICT' },
    });
    expect(slotLockService.releaseBooking).not.toHaveBeenCalled();
  });

  it('allows CUSTOMER to reschedule unpaid PENDING booking to a different price and OWNER to reschedule CONFIRMED booking to any price', async () => {
    // 1. Unpaid PENDING by CUSTOMER -> allowed with recalculated totalPrice
    (txMock.booking as { findUnique: jest.Mock }).findUnique
      .mockResolvedValueOnce({ id: 'booking-1', courtId: 'court-1' })
      .mockResolvedValueOnce({
        id: 'booking-1',
        customerId: 'cust-1',
        courtId: 'court-1',
        status: 'PENDING',
        totalPrice: 150_000,
        cancelBeforeHours: 2,
        payment: null,
        startAt: new Date('2030-11-28T04:00:00.000Z'),
        endAt: new Date('2030-11-28T05:00:00.000Z'),
        court: {
          id: 'court-1',
          venueId: 'venue-1',
          sport: 'BADMINTON',
          venue: { ownerId: 'owner-1' },
        },
      });
    pricingService.quote.mockResolvedValueOnce({
      total: 250_000,
      breakdown: [
        {
          startAt: '2030-11-28T06:00:00.000Z',
          endAt: '2030-11-28T07:00:00.000Z',
          price: 250_000,
          label: 'Giờ vàng',
        },
      ],
    });

    await service.rescheduleBooking(
      'booking-1',
      {
        id: 'cust-1',
        email: 'cust@test.com',
        fullName: 'Cust',
        role: 'CUSTOMER',
        ownerStatus: 'NONE',
      },
      {
        startAt: '2030-11-28T06:00:00.000Z',
        endAt: '2030-11-28T07:00:00.000Z',
      },
    );
    expect(
      (
        (txMock.booking as { updateMany: jest.Mock }).updateMany.mock.calls as Array<[unknown]>
      )[0]?.[0],
    ).toMatchObject({
      where: { id: 'booking-1', status: 'PENDING' },
      data: { totalPrice: 250_000 },
    });

    // 2. CONFIRMED past cancelBeforeHours with different price by OWNER -> allowed
    (txMock.booking as { findUnique: jest.Mock }).findUnique
      .mockResolvedValueOnce({ id: 'booking-1', courtId: 'court-1' })
      .mockResolvedValueOnce({
        id: 'booking-1',
        customerId: 'cust-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        totalPrice: 150_000,
        cancelBeforeHours: 2,
        payment: null,
        startAt: new Date('2030-11-20T01:00:00.000Z'),
        endAt: new Date('2030-11-20T02:00:00.000Z'),
        court: {
          id: 'court-1',
          venueId: 'venue-1',
          sport: 'BADMINTON',
          venue: { ownerId: 'owner-1' },
        },
      });
    pricingService.quote.mockResolvedValueOnce({
      total: 300_000,
      breakdown: [
        {
          startAt: '2030-11-28T06:00:00.000Z',
          endAt: '2030-11-28T07:00:00.000Z',
          price: 300_000,
          label: 'Giờ vàng',
        },
      ],
    });

    await service.rescheduleBooking(
      'booking-1',
      {
        id: 'owner-1',
        email: 'owner@test.com',
        fullName: 'Owner',
        role: 'OWNER',
        ownerStatus: 'APPROVED',
      },
      {
        startAt: '2030-11-28T06:00:00.000Z',
        endAt: '2030-11-28T07:00:00.000Z',
      },
    );
    expect(
      (
        (txMock.booking as { updateMany: jest.Mock }).updateMany.mock.calls as Array<[unknown]>
      )[1]?.[0],
    ).toMatchObject({
      where: { id: 'booking-1', status: 'CONFIRMED' },
      data: { totalPrice: 300_000 },
    });
  });

  it('rejects reschedule to a slot already booked/held by someone else with 409 SLOT_ALREADY_BOOKED without releasing existing locks', async () => {
    (txMock.booking as { findUnique: jest.Mock }).findUnique
      .mockResolvedValueOnce({ id: 'booking-1', courtId: 'court-1' })
      .mockResolvedValueOnce({
        id: 'booking-1',
        customerId: 'cust-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        totalPrice: 150_000,
        cancelBeforeHours: 2,
        payment: null,
        startAt: new Date('2030-11-28T04:00:00.000Z'),
        endAt: new Date('2030-11-28T05:00:00.000Z'),
        court: {
          id: 'court-1',
          venueId: 'venue-1',
          sport: 'BADMINTON',
          venue: { ownerId: 'owner-1' },
        },
      });
    (txMock.slotLock as { findFirst: jest.Mock }).findFirst.mockResolvedValueOnce({
      id: 'other-lock',
      bookingId: 'other-booking',
    });

    await expect(
      service.rescheduleBooking(
        'booking-1',
        {
          id: 'cust-1',
          email: 'cust@test.com',
          fullName: 'Cust',
          role: 'CUSTOMER',
          ownerStatus: 'NONE',
        },
        {
          startAt: '2030-11-28T06:00:00.000Z',
          endAt: '2030-11-28T07:00:00.000Z',
        },
      ),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: 'SLOT_ALREADY_BOOKED' },
    });
    expect(slotLockService.releaseBooking).not.toHaveBeenCalled();
    expect(slotLockService.lockForBooking).not.toHaveBeenCalled();
  });

  it('blocks CUSTOMER from rescheduling paid PENDING booking to a different price or beyond 60 days', async () => {
    // 1. Paid PENDING with price mismatch -> 409 CONFLICT
    (txMock.booking as { findUnique: jest.Mock }).findUnique
      .mockResolvedValueOnce({ id: 'booking-1', courtId: 'court-1' })
      .mockResolvedValueOnce({
        id: 'booking-1',
        customerId: 'cust-1',
        courtId: 'court-1',
        status: 'PENDING',
        totalPrice: 150_000,
        cancelBeforeHours: 2,
        payment: { paidAt: new Date('2030-11-19T12:00:00.000Z') },
        startAt: new Date('2030-11-28T04:00:00.000Z'),
        endAt: new Date('2030-11-28T05:00:00.000Z'),
        court: {
          id: 'court-1',
          venueId: 'venue-1',
          sport: 'BADMINTON',
          venue: { ownerId: 'owner-1' },
        },
      });
    pricingService.quote.mockResolvedValueOnce({
      total: 100_000,
      breakdown: [
        {
          startAt: '2030-11-28T06:00:00.000Z',
          endAt: '2030-11-28T07:00:00.000Z',
          price: 100_000,
          label: 'Giờ thấp điểm',
        },
      ],
    });

    const customerActor = {
      id: 'cust-1',
      email: 'cust@test.com',
      fullName: 'Cust',
      role: 'CUSTOMER' as const,
      ownerStatus: 'NONE' as const,
    };

    await expect(
      service.rescheduleBooking('booking-1', customerActor, {
        startAt: '2030-11-28T06:00:00.000Z',
        endAt: '2030-11-28T07:00:00.000Z',
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: 'CONFLICT' },
    });

    // 2. Reschedule beyond 60 days advance horizon -> 409 SLOT_UNAVAILABLE
    (txMock.booking as { findUnique: jest.Mock }).findUnique
      .mockResolvedValueOnce({ id: 'booking-1', courtId: 'court-1' })
      .mockResolvedValueOnce({
        id: 'booking-1',
        customerId: 'cust-1',
        courtId: 'court-1',
        status: 'PENDING',
        totalPrice: 150_000,
        cancelBeforeHours: 2,
        payment: null,
        startAt: new Date('2030-11-28T04:00:00.000Z'),
        endAt: new Date('2030-11-28T05:00:00.000Z'),
        court: {
          id: 'court-1',
          venueId: 'venue-1',
          sport: 'BADMINTON',
          venue: { ownerId: 'owner-1' },
        },
      });

    await expect(
      service.rescheduleBooking('booking-1', customerActor, {
        startAt: '2031-03-01T04:00:00.000Z',
        endAt: '2031-03-01T05:00:00.000Z',
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: 'SLOT_UNAVAILABLE' },
    });
  });

  it('allows partial self-overlap reschedule (excludes own bookingId in conflict query)', async () => {
    (txMock.booking as { findUnique: jest.Mock }).findUnique
      .mockResolvedValueOnce({ id: 'booking-1', courtId: 'court-1' })
      .mockResolvedValueOnce({
        id: 'booking-1',
        customerId: 'cust-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        totalPrice: 300_000,
        cancelBeforeHours: 2,
        payment: null,
        startAt: new Date('2030-11-28T01:00:00.000Z'),
        endAt: new Date('2030-11-28T03:00:00.000Z'),
        court: {
          id: 'court-1',
          venueId: 'venue-1',
          sport: 'BADMINTON',
          venue: { ownerId: 'owner-1' },
        },
      });
    pricingService.quote.mockResolvedValueOnce({
      total: 300_000,
      breakdown: [
        {
          startAt: '2030-11-28T02:00:00.000Z',
          endAt: '2030-11-28T03:00:00.000Z',
          price: 150_000,
          label: 'Giờ thường',
        },
        {
          startAt: '2030-11-28T03:00:00.000Z',
          endAt: '2030-11-28T04:00:00.000Z',
          price: 150_000,
          label: 'Giờ thường',
        },
      ],
    });

    await service.rescheduleBooking(
      'booking-1',
      {
        id: 'cust-1',
        email: 'cust@test.com',
        fullName: 'Cust',
        role: 'CUSTOMER',
        ownerStatus: 'NONE',
      },
      {
        startAt: '2030-11-28T02:00:00.000Z',
        endAt: '2030-11-28T04:00:00.000Z',
      },
    );

    const findFirstArg = (
      (txMock.slotLock as { findFirst: jest.Mock }).findFirst.mock.calls as Array<
        [{ where: { courtId: string; OR: Array<Record<string, unknown>> } }]
      >
    )[0]?.[0];
    expect(findFirstArg?.where.courtId).toBe('court-1');
    expect(findFirstArg?.where.OR).toContainEqual({
      bookingId: { not: null },
      NOT: { bookingId: 'booking-1' },
    });
    expect(findFirstArg?.where.OR).toContainEqual({
      bookingId: null,
      expiresAt: { gt: new Date('2030-11-20T00:00:00.000Z') },
    });
    expect(slotLockService.releaseBooking).toHaveBeenCalledWith(txMock, 'booking-1');
    expect(slotLockService.lockForBooking).toHaveBeenCalled();
  });

  it('blocks CUSTOMER from rescheduling a booking inside a RecurringSeries and prevents zombie lock race', async () => {
    const customerActor = {
      id: 'cust-1',
      email: 'cust@test.com',
      fullName: 'Cust',
      role: 'CUSTOMER' as const,
      ownerStatus: 'NONE' as const,
    };

    // 1. RecurringSeries child booking -> 409 CONFLICT
    (txMock.booking as { findUnique: jest.Mock }).findUnique
      .mockResolvedValueOnce({ id: 'booking-1', courtId: 'court-1' })
      .mockResolvedValueOnce({
        id: 'booking-1',
        customerId: 'cust-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        totalPrice: 150_000,
        cancelBeforeHours: 2,
        recurringSeriesId: 'series-1',
        paymentCode: null,
        payment: null,
        startAt: new Date('2030-11-28T04:00:00.000Z'),
        endAt: new Date('2030-11-28T05:00:00.000Z'),
        court: {
          id: 'court-1',
          venueId: 'venue-1',
          sport: 'BADMINTON',
          venue: { ownerId: 'owner-1' },
        },
      });

    await expect(
      service.rescheduleBooking('booking-1', customerActor, {
        startAt: '2030-11-28T06:00:00.000Z',
        endAt: '2030-11-28T07:00:00.000Z',
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: 'CONFLICT' },
    });

    // 2. Concurrent status change (updateMany returns count = 0) -> 409 INVALID_STATUS_TRANSITION
    (txMock.booking as { findUnique: jest.Mock }).findUnique
      .mockResolvedValueOnce({ id: 'booking-1', courtId: 'court-1' })
      .mockResolvedValueOnce({
        id: 'booking-1',
        customerId: 'cust-1',
        courtId: 'court-1',
        status: 'CONFIRMED',
        totalPrice: 150_000,
        cancelBeforeHours: 2,
        recurringSeriesId: null,
        paymentCode: null,
        payment: null,
        startAt: new Date('2030-11-28T04:00:00.000Z'),
        endAt: new Date('2030-11-28T05:00:00.000Z'),
        court: {
          id: 'court-1',
          venueId: 'venue-1',
          sport: 'BADMINTON',
          venue: { ownerId: 'owner-1' },
        },
      });
    (txMock.booking as { updateMany: jest.Mock }).updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      service.rescheduleBooking('booking-1', customerActor, {
        startAt: '2030-11-28T06:00:00.000Z',
        endAt: '2030-11-28T07:00:00.000Z',
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: 'INVALID_STATUS_TRANSITION' },
    });
  });

  it('rejects cross-court hold mismatch even when payment is verified paid', async () => {
    paymentsService.claim.mockResolvedValueOnce({ verifiedPaid: true });
    (txMock.bookingHold as { findUnique: jest.Mock }).findUnique.mockResolvedValueOnce({
      id: 'hold-owner-a',
      userId: 'cust-1',
      courtId: 'other-court-owner-a',
      startAt: new Date('2030-11-28T04:00:00.000Z'),
      endAt: new Date('2030-11-28T05:00:00.000Z'),
      expiresAt: new Date('2030-11-20T00:05:00.000Z'),
    });

    await expect(
      service.createBooking('cust-1', {
        courtId: 'court-1',
        startAt: '2030-11-28T04:00:00.000Z',
        endAt: '2030-11-28T05:00:00.000Z',
        holdId: 'hold-owner-a',
        paymentCode: 'SGPAID1234',
        contactPhone: '0901234567',
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: 'HOLD_EXPIRED' },
    });
    expect(txMock.booking).toBeDefined();
    expect((txMock.booking as { create: jest.Mock }).create).not.toHaveBeenCalled();
  });

  it('creates a pending booking when the checkout quote still matches', async () => {
    const result = await service.createBooking(
      'cust-1',
      makeInput({ expectedTotalPrice: 150_000 }),
    );
    expect(result).toMatchObject({ status: 'PENDING', totalPrice: 150_000 });
  });

  it('does not create a booking when the checkout quote has changed', async () => {
    await expect(
      service.createBooking('cust-1', makeInput({ expectedTotalPrice: 120_000 })),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: 'CONFLICT' },
    });
    expect((txMock.booking as { create: jest.Mock }).create).not.toHaveBeenCalled();
    expect(eventEmitter.emit).not.toHaveBeenCalled();
  });

  it('should throw 409 SLOT_UNAVAILABLE when slot is in the past', async () => {
    (txMock.court as { findUnique: jest.Mock }).findUnique.mockResolvedValue(mockCourtActive);
    // startAt in the past
    const pastInput = makeInput({
      startAt: '2020-01-01T04:00:00.000Z',
      endAt: '2020-01-01T05:00:00.000Z',
    });
    await expect(service.createBooking('cust-1', pastInput)).rejects.toThrow(AppException);
    try {
      await service.createBooking('cust-1', pastInput);
    } catch (e) {
      expect(e).toBeInstanceOf(AppException);
      expect((e as AppException).getStatus()).toBe(HttpStatus.CONFLICT);
    }
  });

  it('should throw 409 SLOT_UNAVAILABLE when overlapping maintenance', async () => {
    maintenanceService.findOverlapping.mockResolvedValue([{ id: 'maint-1' }]);
    await expect(service.createBooking('cust-1', makeInput())).rejects.toThrow(AppException);
  });

  it('rejects a reservation spanning two different operating days', async () => {
    (txMock.openingHour as { findMany: jest.Mock }).findMany.mockResolvedValue([
      { ...mockOpeningHours[0], openMinute: 1080, closeMinute: 1560 },
      { ...mockOpeningHours[0], dayOfWeek: 5, openMinute: 0, closeMinute: 360 },
    ]);
    await expect(
      service.createBooking(
        'cust-1',
        makeInput({ startAt: '2030-11-28T16:00:00.000Z', endAt: '2030-11-28T20:00:00.000Z' }),
      ),
    ).rejects.toThrow(AppException);
  });

  it('should throw 409 SLOT_ALREADY_BOOKED on P2002 (non-code)', async () => {
    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '6.0.0',
      meta: { target: ['courtId', 'startAt'] },
    });
    (prisma.$transaction as jest.Mock).mockRejectedValue(p2002);
    await expect(service.createBooking('cust-1', makeInput())).rejects.toThrow(AppException);
    try {
      await service.createBooking('cust-1', makeInput());
    } catch (e) {
      expect(e).toBeInstanceOf(AppException);
      expect((e as AppException).getResponse()).toMatchObject({ code: 'SLOT_ALREADY_BOOKED' });
    }
  });

  it('should retry once on P2002 for code collision', async () => {
    const p2002Code = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '6.0.0',
      meta: { target: ['code'] },
    });
    let callCount = 0;
    (prisma.$transaction as jest.Mock).mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) => {
        callCount++;
        if (callCount === 1) throw p2002Code;
        return fn(txMock);
      },
    );
    const result = await service.createBooking('cust-1', makeInput());
    expect(result.id).toBe('booking-1');
    expect(callCount).toBe(2);
  });

  it('should throw 409 HOLD_EXPIRED when hold has expired', async () => {
    const expiredHold = {
      id: 'hold-1',
      userId: 'cust-1',
      courtId: 'court-1',
      startAt: new Date('2026-11-26T04:00:00.000Z'),
      endAt: new Date('2026-11-26T05:00:00.000Z'),
      expiresAt: new Date('2020-01-01T00:00:00.000Z'), // expired
    };
    (txMock.bookingHold as { findUnique: jest.Mock }).findUnique.mockResolvedValue(expiredHold);

    await expect(service.createBooking('cust-1', makeInput({ holdId: 'hold-1' }))).rejects.toThrow(
      AppException,
    );
  });

  it.each([0, 1])('rejects a two-slot hold if only %s locks can be converted', async (count) => {
    const input = makeInput({ holdId: 'hold-1', endAt: '2030-11-28T06:00:00.000Z' });
    (txMock.bookingHold as { findUnique: jest.Mock }).findUnique.mockResolvedValue({
      id: 'hold-1',
      userId: 'cust-1',
      courtId: 'court-1',
      startAt: new Date(input.startAt),
      endAt: new Date(input.endAt),
      expiresAt: new Date('2031-01-01T00:00:00.000Z'),
    });
    (txMock.slotLock as { updateMany: jest.Mock }).updateMany.mockResolvedValue({ count });
    await expect(service.createBooking('cust-1', input)).rejects.toThrow(AppException);
  });

  it('rechecks expiration after waiting for reservation locks', async () => {
    const now = new Date('2030-11-20T04:00:00.000Z');
    jest.setSystemTime(now);
    const input = makeInput({ holdId: 'hold-1' });
    (txMock.bookingHold as { findUnique: jest.Mock }).findUnique.mockResolvedValue({
      id: 'hold-1',
      userId: 'cust-1',
      courtId: 'court-1',
      startAt: new Date(input.startAt),
      endAt: new Date(input.endAt),
      expiresAt: new Date(now.getTime() + 60000),
    });
    (txMock.$queryRaw as jest.Mock).mockImplementation(() => {
      jest.setSystemTime(new Date(now.getTime() + 120000));
      return Promise.resolve([]);
    });
    (txMock.slotLock as { updateMany: jest.Mock }).updateMany.mockResolvedValue({ count: 1 });
    await expect(service.createBooking('cust-1', input)).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: 'HOLD_EXPIRED' },
    });
  });

  it('converts the entire valid hold into a booking', async () => {
    const input = makeInput({ holdId: 'hold-1' });
    (txMock.bookingHold as { findUnique: jest.Mock }).findUnique.mockResolvedValue({
      id: 'hold-1',
      userId: 'cust-1',
      courtId: 'court-1',
      startAt: new Date(input.startAt),
      endAt: new Date(input.endAt),
      expiresAt: new Date('2031-01-01T00:00:00.000Z'),
    });
    (txMock.slotLock as { updateMany: jest.Mock }).updateMany.mockResolvedValue({ count: 1 });
    expect((await service.createBooking('cust-1', input)).id).toBe('booking-1');
  });

  it('should throw 409 HOLD_EXPIRED when hold belongs to another user', async () => {
    const otherUserHold = {
      id: 'hold-1',
      userId: 'other-user',
      courtId: 'court-1',
      startAt: new Date('2026-11-26T04:00:00.000Z'),
      endAt: new Date('2026-11-26T05:00:00.000Z'),
      expiresAt: new Date('2030-01-01T00:00:00.000Z'),
    };
    (txMock.bookingHold as { findUnique: jest.Mock }).findUnique.mockResolvedValue(otherUserHold);

    await expect(service.createBooking('cust-1', makeInput({ holdId: 'hold-1' }))).rejects.toThrow(
      AppException,
    );
  });
});
