import { HttpStatus } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { mockDeep } from 'jest-mock-extended';
import { AppEvents } from '../../common/events/app-events';
import { AppException } from '../../common/exceptions/app.exception';
import type { PrismaService } from '../../prisma/prisma.service';
import type { BookingsService } from '../bookings/bookings.service';
import type { RecurringService } from '../recurring/recurring.service';
import { PaymentFinalizationService } from './payment-finalization.service';

describe('automatic checkout finalization', () => {
  const prisma = mockDeep<PrismaService>();
  const bookings = mockDeep<BookingsService>();
  const recurring = mockDeep<RecurringService>();
  const eventEmitter = mockDeep<EventEmitter2>();
  const service = new PaymentFinalizationService(prisma, bookings, recurring, eventEmitter);
  const code = 'SGA1B2C3D4E5F60718';
  const input = {
    courtId: 'court-1',
    holdId: 'hold-1',
    startAt: '2030-12-09T10:00:00.000Z',
    endAt: '2030-12-09T11:00:00.000Z',
    contactPhone: '0912345678',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.bookingPayment.updateMany.mockResolvedValue({ count: 1 });
    prisma.$queryRaw.mockResolvedValue([{ locked: true }] as never);
  });

  function quote(paidAt: Date | null) {
    prisma.bookingPayment.findFirst.mockResolvedValue({
      customerId: 'user-1',
      amount: 150000,
      paidAt,
      submittedAt: null,
      completionFailedAt: null,
      checkoutRequest: { kind: 'booking', input },
    } as never);
  }

  it('creates the saved order when the bank confirms and never before', async () => {
    quote(null);
    await service.finalize(code);
    expect(bookings.createBooking.mock.calls).toHaveLength(0);
    quote(new Date());
    await service.finalize(code);
    expect(bookings.createBooking.mock.calls[0]).toEqual([
      'user-1',
      { ...input, paymentCode: code, expectedTotalPrice: 150000 },
    ]);
  });

  it('routes a paid conflict to reconciliation with failureReason and emits PaymentNeedsReview', async () => {
    quote(new Date());
    bookings.createBooking.mockRejectedValueOnce(
      new AppException(HttpStatus.CONFLICT, 'HOLD_EXPIRED', 'Hết hạn'),
    );
    await service.finalize(code);
    expect(prisma.bookingPayment.updateMany.mock.calls[0]?.[0].where).toEqual({
      code,
      submittedAt: null,
      completionFailedAt: null,
    });
    expect(prisma.bookingPayment.updateMany.mock.calls[0]?.[0].data.failureReason).toBe('Hết hạn');
    expect(eventEmitter.emit.mock.calls).toContainEqual([
      AppEvents.PaymentNeedsReview,
      {
        paymentCode: code,
        reason: 'Hết hạn',
      },
    ]);
  });

  it('resumes all verified paid unsubmitted orders including legacy SePay without bankHubMode filter', async () => {
    prisma.bookingPayment.findMany.mockResolvedValue([{ code } as never]);
    quote(new Date());
    await service.resumeBankHubOrders();
    expect(prisma.bookingPayment.findMany.mock.calls[0]?.[0]?.where).toEqual({
      verificationEnabled: true,
      paidAt: { not: null },
      submittedAt: null,
      completionFailedAt: null,
    });
    expect(bookings.createBooking.mock.calls).toHaveLength(1);
  });
});
