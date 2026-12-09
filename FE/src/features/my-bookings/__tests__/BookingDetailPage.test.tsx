import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import { server } from '@/test/msw/server';
import BookingDetailPage from '../pages/BookingDetailPage';

const booking = {
  id: 'booking-1',
  code: 'SG0001',
  status: 'CONFIRMED' as const,
  court: { id: 'court-1', name: 'Sân 1', sport: 'FOOTBALL' as const },
  venue: { id: 'venue-1', name: 'Sân Hoa Lư', slug: 'hoa-lu', address: 'TP. Hồ Chí Minh' },
  customer: { id: 'customer-1', fullName: 'Nguyễn Văn A', phone: '0900000000' },
  startAt: '2026-11-20T11:00:00.000Z',
  endAt: '2026-11-20T12:00:00.000Z',
  totalPrice: 300000,
  priceBreakdown: [{ startAt: '2026-11-20T11:00:00.000Z', endAt: '2026-11-20T12:00:00.000Z', price: 300000, label: 'Giờ thường' }],
  contactPhone: '0900000000',
  note: null,
  cancelReason: null,
  rejectReason: null,
  recurringSeriesId: null,
  createdAt: '2026-11-19T00:00:00.000Z',
  allowedActions: ['CANCEL'] as const,
  cancelDeadline: '2026-11-20T08:00:00.000Z',
  timeline: [{ status: 'CONFIRMED' as const, at: '2026-11-19T01:00:00.000Z' }],
  review: null,
  venueCancelBeforeHours: 3,
};

describe('BookingDetailPage', () => {
  it('căn giá theo khung giờ và giữ đúng ngày khi lịch đặt qua nửa đêm', async () => {
    const startAt = '2026-11-20T16:00:00.000Z';
    const endAt = '2026-11-20T17:00:00.000Z';
    server.use(http.get('/api/bookings/booking-1', () => HttpResponse.json({
      data: {
        ...booking,
        startAt,
        endAt,
        priceBreakdown: [{ startAt, endAt, price: 300000, label: 'Giờ vàng' }],
      },
    })));

    renderWithProviders(<BookingDetailPage />, { route: '/me/bookings/booking-1', path: '/me/bookings/:id' });

    const prices = await screen.findByRole('table', { name: 'Chi tiết giá' });
    const row = within(prices).getByRole('row', { name: /20\/11\/2026 23:00.*21\/11\/2026 00:00/ });
    expect(within(row).getByText('Giờ vàng')).toBeVisible();
    expect(within(row).getByText('300.000 ₫')).toBeVisible();
  });

  it('cho phép nhập lý do và gửi yêu cầu hủy', async () => {
    const user = userEvent.setup();
    let payload: unknown;
    let cancelled = false;
    server.use(
      http.get('/api/bookings/booking-1', () => HttpResponse.json({ data: cancelled ? { ...booking, status: 'CANCELLED', allowedActions: [] } : booking })),
      http.patch('/api/bookings/booking-1/cancel', async ({ request }) => {
        payload = await request.json();
        cancelled = true;
        return HttpResponse.json({ data: { ...booking, status: 'CANCELLED', allowedActions: [] } });
      }),
    );

    renderWithProviders(<BookingDetailPage />, { route: '/me/bookings/booking-1', path: '/me/bookings/:id' });
    expect(await screen.findAllByText('Đã xác nhận')).not.toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Hủy đơn' }));
    await user.type(screen.getByPlaceholderText('Lý do hủy (không bắt buộc)'), 'Có việc đột xuất');
    await user.click(screen.getByRole('button', { name: 'Xác nhận hủy' }));

    await waitFor(() => expect(payload).toEqual({ reason: 'Có việc đột xuất' }));
    expect(await screen.findByText('Đã hủy')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hủy đơn' })).not.toBeInTheDocument();
  });

  it('hiển thị đánh giá hiện có, phản hồi và nhãn timeline tiếng Việt', async () => {
    server.use(http.get('/api/bookings/booking-1', () => HttpResponse.json({ data: {
      ...booking,
      status: 'COMPLETED',
      allowedActions: ['COMPLAIN'],
      priceBreakdown: [{ ...booking.priceBreakdown[0], label: undefined }],
      review: { id: 'review-1', rating: 4, comment: 'Sân sạch sẽ', ownerReply: 'Cảm ơn bạn' },
    } })));
    renderWithProviders(<BookingDetailPage />, { route: '/me/bookings/booking-1', path: '/me/bookings/:id' });
    expect(await screen.findByText('Sân sạch sẽ')).toBeInTheDocument();
    expect(screen.getByText('Cảm ơn bạn')).toBeInTheDocument();
    expect(screen.getByText('Đã xác nhận')).toBeInTheDocument();
    expect(screen.queryByText(/CONFIRMED/)).not.toBeInTheDocument();
    expect(screen.queryByText(/2026-11-20T11:00:00/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đánh giá' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Khiếu nại' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sân Hoa Lư' })).toHaveAttribute('href', '/venues/hoa-lu');
  });

  it('hiển thị lỗi khi máy chủ từ chối hủy quá hạn', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('/api/bookings/booking-1', () => HttpResponse.json({ data: booking })),
      http.patch('/api/bookings/booking-1/cancel', () =>
        HttpResponse.json(
          {
            statusCode: 409,
            error: 'Conflict',
            code: 'CANCELLATION_NOT_ALLOWED',
            message: 'Đã quá hạn hủy',
            path: '/api/bookings/booking-1/cancel',
            timestamp: '2026-11-20T00:00:00.000Z',
          },
          { status: 409 },
        ),
      ),
    );

    renderWithProviders(<BookingDetailPage />, { route: '/me/bookings/booking-1', path: '/me/bookings/:id' });
    await user.click(await screen.findByRole('button', { name: 'Hủy đơn' }));
    await user.click(screen.getByRole('button', { name: 'Xác nhận hủy' }));

    expect(await screen.findByText('Đã quá hạn hủy')).toBeInTheDocument();
  });

  it('cho phép đổi giờ đơn sắp tới cùng mức giá và gửi mốc UTC chuẩn', async () => {
    const user = userEvent.setup();
    const upcomingBooking = {
      ...booking,
      startAt: '2099-11-20T11:00:00.000Z',
      endAt: '2099-11-20T12:00:00.000Z',
      cancelDeadline: '2099-11-20T08:00:00.000Z',
    };
    let payload: unknown;
    server.use(
      http.get('/api/bookings/booking-1', () => HttpResponse.json({ data: upcomingBooking })),
      http.post('/api/pricing/quote', () =>
        HttpResponse.json({
          data: {
            total: 300000,
            breakdown: [
              {
                startAt: '2099-11-21T11:00:00.000Z',
                endAt: '2099-11-21T12:00:00.000Z',
                price: 300000,
                label: 'Giờ thường',
              },
            ],
          },
        }),
      ),
      http.patch('/api/bookings/booking-1/reschedule', async ({ request }) => {
        payload = await request.json();
        return HttpResponse.json({
          data: {
            ...upcomingBooking,
            startAt: '2099-11-21T11:00:00.000Z',
            endAt: '2099-11-21T12:00:00.000Z',
          },
        });
      }),
    );

    renderWithProviders(<BookingDetailPage />, { route: '/me/bookings/booking-1', path: '/me/bookings/:id' });
    await user.click(await screen.findByRole('button', { name: 'Đổi giờ' }));

    // Ban đầu chưa đổi lịch -> nút xác nhận bị vô hiệu hóa
    expect(screen.getByRole('button', { name: 'Xác nhận đổi giờ' })).toBeDisabled();

    const dateInput = await screen.findByLabelText('Ngày chơi mới');
    expect(dateInput).toHaveValue('2099-11-20');
    fireEvent.change(dateInput, { target: { value: '2099-11-21' } });

    expect(await screen.findByText(/Cùng mức giá/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Xác nhận đổi giờ' }));

    await waitFor(() =>
      expect(payload).toEqual({
        startAt: '2099-11-21T11:00:00.000Z',
        endAt: '2099-11-21T12:00:00.000Z',
      }),
    );
  });

  it('chặn đổi giờ khi khung giờ mới lệch giá trên đơn đã xác nhận và ẩn nút khi quá hạn hủy', async () => {
    const user = userEvent.setup();
    const upcomingBooking = {
      ...booking,
      startAt: '2099-11-20T11:00:00.000Z',
      endAt: '2099-11-20T12:00:00.000Z',
      cancelDeadline: '2099-11-20T08:00:00.000Z',
    };
    server.use(
      http.get('/api/bookings/booking-1', () => HttpResponse.json({ data: upcomingBooking })),
      http.post('/api/pricing/quote', () =>
        HttpResponse.json({
          data: {
            total: 450000,
            breakdown: [
              {
                startAt: '2099-11-21T11:00:00.000Z',
                endAt: '2099-11-21T12:00:00.000Z',
                price: 450000,
                label: 'Giờ vàng',
              },
            ],
          },
        }),
      ),
    );

    const { unmount } = renderWithProviders(<BookingDetailPage />, {
      route: '/me/bookings/booking-1',
      path: '/me/bookings/:id',
    });
    await user.click(await screen.findByRole('button', { name: 'Đổi giờ' }));

    const dateInput = await screen.findByLabelText('Ngày chơi mới');
    fireEvent.change(dateInput, { target: { value: '2099-11-21' } });

    expect(await screen.findByText(/Chênh lệch giá: \+150\.000/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xác nhận đổi giờ' })).toBeDisabled();
    unmount();

    // Đơn CONFIRMED sắp diễn ra nhưng đã quá hạn cancelDeadline -> ẩn nút Đổi giờ
    server.use(
      http.get('/api/bookings/booking-1', () =>
        HttpResponse.json({
          data: {
            ...booking,
            startAt: '2099-11-20T11:00:00.000Z',
            endAt: '2099-11-20T12:00:00.000Z',
            cancelDeadline: '2020-01-01T00:00:00.000Z',
          },
        }),
      ),
    );
    renderWithProviders(<BookingDetailPage />, {
      route: '/me/bookings/booking-1',
      path: '/me/bookings/:id',
    });
    expect(await screen.findByText('Đơn SG0001')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đổi giờ' })).not.toBeInTheDocument();
  });

  it('hiển thị lỗi máy chủ khi đổi giờ trùng khung đã có người đặt', async () => {
    const user = userEvent.setup();
    const upcomingBooking = {
      ...booking,
      startAt: '2099-11-20T11:00:00.000Z',
      endAt: '2099-11-20T12:00:00.000Z',
      cancelDeadline: '2099-11-20T08:00:00.000Z',
    };
    server.use(
      http.get('/api/bookings/booking-1', () => HttpResponse.json({ data: upcomingBooking })),
      http.post('/api/pricing/quote', () =>
        HttpResponse.json({
          data: {
            total: 300000,
            breakdown: [
              {
                startAt: '2099-11-21T11:00:00.000Z',
                endAt: '2099-11-21T12:00:00.000Z',
                price: 300000,
                label: 'Giờ thường',
              },
            ],
          },
        }),
      ),
      http.patch('/api/bookings/booking-1/reschedule', () =>
        HttpResponse.json(
          {
            statusCode: 409,
            error: 'Conflict',
            code: 'SLOT_ALREADY_BOOKED',
            message: 'Khung giờ mới đã có người đặt',
            path: '/api/bookings/booking-1/reschedule',
            timestamp: '2099-11-19T00:00:00.000Z',
          },
          { status: 409 },
        ),
      ),
    );

    renderWithProviders(<BookingDetailPage />, { route: '/me/bookings/booking-1', path: '/me/bookings/:id' });
    await user.click(await screen.findByRole('button', { name: 'Đổi giờ' }));

    const dateInput = await screen.findByLabelText('Ngày chơi mới');
    fireEvent.change(dateInput, { target: { value: '2099-11-21' } });

    expect(await screen.findByText(/Cùng mức giá/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Xác nhận đổi giờ' }));

    expect(await screen.findByText('Khung giờ mới đã có người đặt')).toBeInTheDocument();
  });
});
