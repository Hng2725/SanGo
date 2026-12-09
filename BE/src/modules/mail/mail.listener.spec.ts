import { Logger } from '@nestjs/common';
import { MailListener } from './mail.listener';
import type { MailService } from './mail.service';

describe('MailListener', () => {
  const prisma = {
    booking: { findUnique: jest.fn() },
    user: { findUnique: jest.fn(), findMany: jest.fn() },
    recurringSeries: { findUnique: jest.fn() },
    bookingPayment: { findUnique: jest.fn() },
    complaint: { findUnique: jest.fn() },
  };
  const mail = {
    send: jest.fn<ReturnType<MailService['send']>, Parameters<MailService['send']>>(),
  };
  const config = { get: jest.fn().mockReturnValue('https://sango.vn') };
  const listener = new MailListener(prisma as never, mail as never, config as never);

  const sampleBooking = {
    code: 'SG001',
    startAt: new Date('2026-11-20T10:00:00Z'), // 17:00 VN
    endAt: new Date('2026-11-20T12:00:00Z'), // 19:00 VN
    totalPrice: 300000,
    cancelReason: 'Bận đột xuất',
    rejectReason: 'Quá hạn xác nhận',
    refundStatus: 'PENDING',
    payment: { paidAt: new Date('2026-11-20T09:00:00Z') },
    customer: { email: 'customer@sango.vn', fullName: 'Khách hàng' },
    court: {
      name: 'Sân 1',
      venue: {
        name: 'Sân xanh',
        address: '123 Lê Lợi, Q1',
        owner: { email: 'owner@sango.vn' },
      },
    },
  };

  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    config.get.mockReturnValue('https://sango.vn');
    mail.send.mockResolvedValue(undefined);
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  it('sends enriched booking confirmation to the customer', async () => {
    prisma.booking.findUnique.mockResolvedValue(sampleBooking);
    await listener.bookingConfirmed({ bookingId: 'b1' });
    expect(mail.send).toHaveBeenCalledWith(expect.objectContaining({ to: 'customer@sango.vn' }));
    const html = mail.send.mock.calls[0]?.[0]?.html ?? '';
    expect(html).toContain('17:00 - 19:00');
    expect(html).toContain('123 Lê Lợi, Q1');
    expect(html).toContain('300.000 ₫');
    expect(html).toContain('https://sango.vn/my-bookings');
  });

  it('catches DB query errors inside event handlers without rejecting', async () => {
    prisma.booking.findUnique.mockRejectedValue(new Error('DB connection lost'));
    await expect(listener.bookingConfirmed({ bookingId: 'b1' })).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalled();
  });

  it('does not throw when delivery fails', async () => {
    prisma.booking.findUnique.mockResolvedValue(sampleBooking);
    mail.send.mockRejectedValue(new Error('SMTP unavailable'));
    await expect(listener.bookingConfirmed({ bookingId: 'b1' })).resolves.toBeUndefined();
  });

  it('notifies BOTH customer and venue owner on bookingCancelled with refund notice', async () => {
    prisma.booking.findUnique.mockResolvedValue(sampleBooking);
    await listener.bookingCancelled({ bookingId: 'b1' });
    expect(mail.send).toHaveBeenCalledTimes(2);
    const customerMail = mail.send.mock.calls.find(([i]) => i.to === 'customer@sango.vn')?.[0];
    const ownerMail = mail.send.mock.calls.find(([i]) => i.to === 'owner@sango.vn')?.[0];
    expect(customerMail?.html).toContain('Bận đột xuất');
    expect(customerMail?.html).toContain('hoàn tiền');
    expect(ownerMail?.html).toContain('Bận đột xuất');
    expect(ownerMail?.html).toContain('hoàn tiền');
  });

  it('notifies customer and venue owner on bookingRejected when rejectReason is present', async () => {
    prisma.booking.findUnique.mockResolvedValue(sampleBooking);
    await listener.bookingRejected({ bookingId: 'b1' });
    expect(mail.send).toHaveBeenCalledTimes(2);
    expect(mail.send).toHaveBeenCalledWith(expect.objectContaining({ to: 'customer@sango.vn' }));
    expect(mail.send).toHaveBeenCalledWith(expect.objectContaining({ to: 'owner@sango.vn' }));
  });

  it('sends one recurring summary each to the customer and venue owner', async () => {
    prisma.recurringSeries.findUnique.mockResolvedValue({
      weeks: 12,
      firstDate: '2026-11-20',
      _count: { bookings: 10 },
      customer: { email: 'customer@sango.vn', fullName: '<Khách>' },
      court: {
        name: 'Sân <1>',
        venue: { name: 'Sân xanh', address: 'Q1', owner: { email: 'owner@sango.vn' } },
      },
    });
    await listener.recurringCreated({ seriesId: 'r1' });
    expect(mail.send).toHaveBeenCalledTimes(2);
    const ownerMessage = mail.send.mock.calls.find(([input]) => input.to === 'owner@sango.vn')?.[0];
    expect(ownerMessage?.html).toContain('10');
    expect(mail.send).toHaveBeenCalledWith(expect.objectContaining({ to: 'customer@sango.vn' }));
    expect(mail.send.mock.calls.map(([input]) => input.html).join('')).not.toContain('<Khách>');
  });

  it('sends single aggregated emails for recurringConfirmed and recurringCancelled', async () => {
    prisma.recurringSeries.findUnique.mockResolvedValue({
      weeks: 4,
      firstDate: '2026-11-20',
      _count: { bookings: 4 },
      customer: { email: 'customer@sango.vn', fullName: 'Khách' },
      court: {
        name: 'Sân 1',
        venue: { name: 'Sân xanh', address: 'Q1', owner: { email: 'owner@sango.vn' } },
      },
    });
    await listener.recurringConfirmed({ seriesId: 'r1', count: 4 });
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(mail.send.mock.calls[0]?.[0]?.to).toBe('customer@sango.vn');
    expect(mail.send.mock.calls[0]?.[0]?.html).toContain('4 buổi');

    mail.send.mockClear();
    await listener.recurringCancelled({ seriesId: 'r1', count: 3 });
    expect(mail.send).toHaveBeenCalledTimes(2);
    expect(mail.send).toHaveBeenCalledWith(expect.objectContaining({ to: 'customer@sango.vn' }));
    expect(mail.send).toHaveBeenCalledWith(expect.objectContaining({ to: 'owner@sango.vn' }));
  });

  it('emails customer, venue owners, and active admins on paymentNeedsReview', async () => {
    prisma.bookingPayment.findUnique.mockResolvedValue({
      code: 'PAY123',
      amount: 200000,
      receivedAmount: 150000,
      failureReason: 'Thiếu tiền',
      customer: { email: 'customer@sango.vn', fullName: 'Khách' },
      bookings: [{ court: { venue: { owner: { email: 'owner@sango.vn', fullName: 'Owner' } } } }],
    });
    prisma.user.findMany.mockResolvedValue([{ email: 'admin@sango.vn' }]);

    await listener.paymentNeedsReview({ paymentCode: 'PAY123', reason: 'UNDERPAID' });
    expect(mail.send).toHaveBeenCalledTimes(3);
    expect(mail.send.mock.calls.map(([i]) => i.to).sort()).toEqual([
      'admin@sango.vn',
      'customer@sango.vn',
      'owner@sango.vn',
    ]);
  });

  it('sends password reset, account status changed, and complaint updated emails', async () => {
    await listener.passwordResetRequested({
      email: 'user@sango.vn',
      fullName: 'User',
      token: 'tok123',
    });
    expect(mail.send.mock.calls[0]?.[0]?.html).toContain('token=tok123');

    mail.send.mockClear();
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      email: 'user@sango.vn',
      fullName: 'User',
    });
    await listener.accountStatusChanged({
      userId: 'u1',
      status: 'LOCKED',
      reason: 'Gian lận',
    });
    expect(mail.send.mock.calls[0]?.[0]?.html).toContain('Gian lận');

    mail.send.mockClear();
    prisma.complaint.findUnique.mockResolvedValue({
      id: 'c1',
      title: 'Sân bẩn',
      status: 'RESOLVED',
      adminResponse: 'Đã nhắc nhở chủ sân',
      author: { email: 'author@sango.vn', fullName: 'Khách' },
      venue: { name: 'Sân xanh' },
    });
    await listener.complaintUpdated({ complaintId: 'c1' });
    expect(mail.send.mock.calls[0]?.[0]?.to).toBe('author@sango.vn');
    expect(mail.send.mock.calls[0]?.[0]?.html).toContain('Đã giải quyết');
    expect(mail.send.mock.calls[0]?.[0]?.html).toContain('Đã nhắc nhở chủ sân');
  });
});
