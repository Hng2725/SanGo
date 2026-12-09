import { Test } from '@nestjs/testing';
import { HttpStatus } from '@nestjs/common';
import { HoldsService } from './holds.service';
import { PrismaService } from '../../prisma/prisma.service';
import { BookingsService } from '../bookings/bookings.service';
import { SlotLockService } from '../bookings/slot-lock.service';
import { PricingService } from '../pricing/pricing.service';
import { PaymentsService } from '../payments/payments.service';
import { OwnerPaymentSettingsService } from '../stats/owner-payment-settings.service';
import { AppException } from '../../common/exceptions/app.exception';
import { Prisma } from '@prisma/client';

const mockCourtActive = {
  id: 'court-1',
  venueId: 'venue-1',
  isActive: true,
  venue: { id: 'venue-1', status: 'ACTIVE' },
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
const checkoutHold = {
  courtId: 'court-1',
  startAt: new Date('2030-11-28T04:00:00.000Z'),
  endAt: new Date('2030-11-28T05:00:00.000Z'),
  expiresAt: new Date('2030-11-28T03:55:00.000Z'),
  court: {
    id: 'court-1',
    venueId: 'venue-1',
    venue: { ownerId: 'owner-1' },
  },
};

describe('HoldsService', () => {
  let service: HoldsService;
  let prisma: Record<string, unknown>;
  let bookingsService: Record<string, jest.Mock>;
  let slotLockService: Record<string, jest.Mock>;
  const quote = jest.fn();
  const getTransfer = jest.fn();

  const txMock: Record<string, unknown> = {};

  beforeEach(async () => {
    txMock.$queryRaw = jest.fn().mockResolvedValue([]);
    txMock.bookingHold = {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      delete: jest.fn().mockResolvedValue(undefined),
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      create: jest.fn().mockResolvedValue({
        id: 'hold-1',
        userId: 'user-1',
        courtId: 'court-1',
        startAt: new Date('2030-11-28T04:00:00.000Z'),
        endAt: new Date('2030-11-28T05:00:00.000Z'),
        expiresAt: new Date('2030-11-28T04:05:00.000Z'),
      }),
    };
    txMock.court = { findUnique: jest.fn().mockResolvedValue(mockCourtActive) };
    txMock.openingHour = { findMany: jest.fn().mockResolvedValue(mockOpeningHours) };
    txMock.slotLock = {
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      count: jest.fn().mockResolvedValue(1),
    };

    bookingsService = {
      assertSlotsBookable: jest.fn().mockResolvedValue(undefined),
    };

    slotLockService = {
      purgeExpiredHoldLocks: jest.fn().mockResolvedValue(undefined),
    };
    quote.mockReset().mockResolvedValue({ total: 300_000 });
    getTransfer.mockReset().mockResolvedValue(null);

    prisma = {
      $transaction: jest
        .fn()
        .mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => fn(txMock)),
      bookingHold: txMock.bookingHold,
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        HoldsService,
        { provide: PrismaService, useValue: prisma },
        { provide: BookingsService, useValue: bookingsService },
        { provide: SlotLockService, useValue: slotLockService },
        { provide: PricingService, useValue: { quote } },
        { provide: PaymentsService, useValue: { quote: jest.fn(), keepsHold: jest.fn() } },
        { provide: OwnerPaymentSettingsService, useValue: { get: getTransfer } },
      ],
    }).compile();

    service = moduleRef.get(HoldsService);
  });

  it('should create a hold successfully', async () => {
    const result = await service.createHold('user-1', {
      courtId: 'court-1',
      startAt: '2030-11-28T04:00:00.000Z',
      endAt: '2030-11-28T05:00:00.000Z',
    });
    expect(result.id).toBe('hold-1');
    expect(result.courtId).toBe('court-1');
  });

  it('should throw 409 on P2002 (slot already taken)', async () => {
    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '6.0.0',
      meta: { target: ['courtId', 'startAt'] },
    });
    (prisma.$transaction as jest.Mock).mockRejectedValue(p2002);

    await expect(
      service.createHold('user-1', {
        courtId: 'court-1',
        startAt: '2030-11-28T04:00:00.000Z',
        endAt: '2030-11-28T05:00:00.000Z',
      }),
    ).rejects.toThrow(AppException);
  });

  it('should throw 403 when deleting hold of another user', async () => {
    (prisma.bookingHold as { findUnique: jest.Mock }).findUnique.mockResolvedValue({
      id: 'hold-1',
      userId: 'other-user',
    });

    await expect(service.deleteHold('hold-1', 'user-1')).rejects.toThrow(AppException);
    try {
      await service.deleteHold('hold-1', 'user-1');
    } catch (e) {
      expect(e).toBeInstanceOf(AppException);
      expect((e as AppException).getStatus()).toBe(HttpStatus.FORBIDDEN);
    }
  });

  it('should delete own hold successfully', async () => {
    (prisma.bookingHold as { findUnique: jest.Mock }).findUnique.mockResolvedValue({
      id: 'hold-1',
      userId: 'user-1',
    });

    await expect(service.deleteHold('hold-1', 'user-1')).resolves.toBeUndefined();
  });

  it('should purge expired holds via cron', async () => {
    await expect(service.purgeExpiredHolds()).resolves.toBeUndefined();
  });

  describe('checkout payment', () => {
    const readHold = () => (txMock.bookingHold as { findFirst: jest.Mock }).findFirst;

    beforeEach(() => {
      jest.useFakeTimers().setSystemTime(new Date('2030-11-28T03:50:00.000Z'));
    });
    afterEach(() => jest.useRealTimers());

    it('uses the held court and venue owner to return the price and transfer account', async () => {
      readHold().mockResolvedValue(checkoutHold);
      const transfer = { accountNumber: '001234', bankName: 'ACB', qrImageDataUrl: null };
      getTransfer.mockResolvedValue(transfer);

      await expect(service.getPayment('hold-1', 'user-1')).resolves.toEqual({
        transfer,
        totalPrice: 300_000,
      });
      expect(readHold()).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'hold-1',
            userId: 'user-1',
            expiresAt: { gt: new Date() },
          },
        }),
      );
      expect(bookingsService.assertSlotsBookable).toHaveBeenCalledWith(
        txMock,
        { id: 'court-1', venueId: 'venue-1' },
        checkoutHold.startAt,
        checkoutHold.endAt,
        new Date(),
      );
      expect(quote).toHaveBeenCalledWith(
        'court-1',
        checkoutHold.startAt,
        checkoutHold.endAt,
        txMock,
      );
      expect(getTransfer).toHaveBeenCalledWith('owner-1', txMock);
    });

    it('returns null when the venue owner has not configured a transfer account', async () => {
      readHold().mockResolvedValue(checkoutHold);
      await expect(service.getPayment('hold-1', 'user-1')).resolves.toEqual({
        transfer: null,
        totalPrice: 300_000,
      });
    });

    it('does not quote or disclose transfer information for an invalid hold', async () => {
      readHold().mockResolvedValue(null);
      await expect(service.getPayment('hold-1', 'other-user')).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
        response: { code: 'HOLD_EXPIRED' },
      });
      expect(quote).not.toHaveBeenCalled();
      expect(getTransfer).not.toHaveBeenCalled();
    });

    it('rejects a hold if its reserved slots are missing', async () => {
      readHold().mockResolvedValue(checkoutHold);
      (txMock.slotLock as { count: jest.Mock }).count.mockResolvedValue(0);
      await expect(service.getPayment('hold-1', 'user-1')).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
        response: { code: 'HOLD_EXPIRED' },
      });
      expect(getTransfer).not.toHaveBeenCalled();
    });

    it('rechecks the hold expiration after waiting for the court lock', async () => {
      readHold().mockResolvedValue(checkoutHold);
      bookingsService.assertSlotsBookable.mockImplementation(() => {
        jest.setSystemTime(checkoutHold.expiresAt);
        return Promise.resolve();
      });
      await expect(service.getPayment('hold-1', 'user-1')).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
        response: { code: 'HOLD_EXPIRED' },
      });
      expect(getTransfer).not.toHaveBeenCalled();
    });
  });
});
