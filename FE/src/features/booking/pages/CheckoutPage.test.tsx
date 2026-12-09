import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StrictMode } from 'react';
import { App } from 'antd';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router';
import { makeStore } from '@/app/store';
import { draftStarted, holdAttached, paymentSessionSaved } from '../model/bookingDraftSlice';
import CheckoutPage from './CheckoutPage';

const mockVenue = { id: 'v1', slug: 'san-abc', name: 'Sân ABC' };
const mockCourt = {
  id: 'c1',
  name: 'Sân 1',
  sport: 'BADMINTON' as const,
  status: 'ACTIVE' as const,
};
const NOW_ISO = '2026-12-01T00:30:00.000Z';
const HOLD_EXPIRES = '2026-12-01T00:35:00.000Z';
const transferInfo = {
  bankName: 'Vietcombank',
  accountNumber: '0012345678',
};
const mockSlots = [
  {
    startAt: '2026-12-01T01:00:00.000Z',
    endAt: '2026-12-01T02:00:00.000Z',
    price: 100000,
    label: '08:00',
  },
];

function renderCheckout(store: ReturnType<typeof makeStore>, strict = false) {
  const ui = (
    <App>
      <Provider store={store}>
        <MemoryRouter initialEntries={['/venues/san-abc', '/booking/checkout']}>
          <Routes>
            <Route path="/venues/san-abc" element={<div>Venue Detail</div>} />
            <Route path="/booking/checkout" element={<CheckoutPage />} />
            <Route path="/me/bookings/:id" element={<div>Booking Detail</div>} />
          </Routes>
        </MemoryRouter>
      </Provider>
    </App>
  );
  return render(strict ? <StrictMode>{ui}</StrictMode> : ui);
}

function storeWithHold() {
  const store = makeStore();
  const hour = 3_600_000;
  const start = Math.ceil((Date.now() + hour) / hour) * hour;
  const slots = [
    {
      ...mockSlots[0],
      startAt: new Date(start).toISOString(),
      endAt: new Date(start + hour).toISOString(),
    },
  ];
  store.dispatch(draftStarted({ venue: mockVenue, court: mockCourt, slots }));
  store.dispatch(
    holdAttached({ holdId: 'hold-1', holdExpiresAt: new Date(Date.now() + 300_000).toISOString() }),
  );
  return store;
}

describe('CheckoutPage', () => {
  beforeEach(() => {
    sessionStorage.clear();
    server.use(
      http.post('/api/pricing/quote', () =>
        HttpResponse.json({
          data: {
            total: 100000,
            breakdown: [
              {
                startAt: '2026-12-01T01:00:00.000Z',
                endAt: '2026-12-01T02:00:00.000Z',
                price: 100000,
                label: '08:00 – 09:00',
              },
            ],
          },
        }),
      ),
      http.post('/api/holds/:id/payment', () =>
        HttpResponse.json({ data: { transfer: transferInfo, totalPrice: 125000 } }),
      ),
      http.delete('/api/holds/:id', () => new HttpResponse(null, { status: 204 })),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('countdown reaches 0 → submit button disabled', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW_ISO));

    const store = makeStore();
    store.dispatch(draftStarted({ venue: mockVenue, court: mockCourt, slots: mockSlots }));
    store.dispatch(holdAttached({ holdId: 'hold-1', holdExpiresAt: HOLD_EXPIRES }));

    renderCheckout(store);

    expect(screen.getByRole('heading', { level: 1, name: 'Xác nhận đặt sân' })).toBeInTheDocument();
    const submitBtn = screen.getByTestId('submit-booking');
    expect(submitBtn).not.toBeDisabled();
    expect(screen.getByTestId('hold-countdown')).toHaveTextContent('05:00');

    act(() => {
      vi.advanceTimersByTime(5 * 60 * 1000 + 1000);
    });

    expect(submitBtn).toBeDisabled();
    expect(screen.getByTestId('hold-countdown')).toHaveTextContent(/đã hết/i);
  });

  it('409 on createBooking shows error message', async () => {
    server.use(
      http.post('/api/bookings', () =>
        HttpResponse.json(
          {
            statusCode: 409,
            error: 'Conflict',
            code: 'SLOT_ALREADY_BOOKED',
            message: 'Khung giờ đã được đặt',
            path: '/bookings',
            timestamp: new Date().toISOString(),
          },
          { status: 409 },
        ),
      ),
    );

    renderCheckout(storeWithHold());

    await waitFor(() => {
      expect(screen.getByTestId('submit-booking')).toBeInTheDocument();
    });

    const phoneInput = screen.getByPlaceholderText('0912345678');
    fireEvent.change(phoneInput, { target: { value: '0912345678' } });

    fireEvent.click(screen.getByTestId('submit-booking'));
    await userEvent.click(await screen.findByRole('button', { name: 'Xác nhận thanh toán' }));

    await waitFor(
      () => {
        const notice = document.querySelector('.ant-message-notice');
        const inlineErr = screen.queryByText(/vừa bị đặt/i);
        expect(notice ?? inlineErr).toBeTruthy();
      },
      { timeout: 3000 },
    );
  });

  it('keeps the hold through StrictMode replay and does not release it after successful booking', async () => {
    const user = userEvent.setup();
    let releases = 0;
    let orders = 0;
    server.use(
      http.delete('/api/holds/:id', () => {
        releases += 1;
        return new HttpResponse(null, { status: 204 });
      }),
      http.post('/api/bookings', async ({ request }) => {
        orders += 1;
        expect(await request.json()).toMatchObject({
          holdId: 'hold-1',
          expectedTotalPrice: 125000,
          contactPhone: '0912345678',
          note: 'Đơn qua bước chuyển khoản',
        });
        return HttpResponse.json({ data: { id: 'booking-1' } }, { status: 201 });
      }),
    );
    renderCheckout(storeWithHold(), true);
    await screen.findByRole('cell', { name: '08:00 – 09:00' });
    expect(releases).toBe(0);
    await user.type(screen.getByPlaceholderText('0912345678'), '0912345678');
    await user.type(screen.getByRole('textbox', { name: 'Ghi chú' }), 'Đơn qua bước chuyển khoản');
    await user.click(screen.getByTestId('submit-booking'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Thanh toán chuyển khoản' }),
    ).toBeVisible();
    expect(await screen.findByText('Vietcombank')).toBeVisible();
    expect(screen.getByText('0012345678')).toBeVisible();
    expect(screen.getByText('125.000 ₫')).toBeVisible();
    expect(orders).toBe(0);
    expect(releases).toBe(0);

    await user.click(screen.getByRole('button', { name: 'Quay lại' }));
    expect(screen.getByPlaceholderText('0912345678')).toHaveValue('0912345678');
    expect(screen.getByRole('textbox', { name: 'Ghi chú' })).toHaveValue(
      'Đơn qua bước chuyển khoản',
    );

    await user.click(screen.getByTestId('submit-booking'));
    await user.click(await screen.findByRole('button', { name: 'Xác nhận thanh toán' }));
    expect(await screen.findByText('Booking Detail')).toBeInTheDocument();
    expect(orders).toBe(1);
    expect(releases).toBe(0);
  });

  it('lets customers send a booking when an owner has no transfer settings', async () => {
    const user = userEvent.setup();
    server.use(
      http.post('/api/holds/:id/payment', () =>
        HttpResponse.json({ data: { transfer: null, totalPrice: 100000 } }),
      ),
      http.post('/api/bookings', () =>
        HttpResponse.json({ data: { id: 'booking-1' } }, { status: 201 }),
      ),
    );
    renderCheckout(storeWithHold());
    await user.type(screen.getByPlaceholderText('0912345678'), '0912345678');
    await user.click(screen.getByTestId('submit-booking'));
    expect(await screen.findByText(/chủ sân chưa cung cấp thông tin chuyển khoản/i)).toBeVisible();
    expect(screen.queryByRole('img', { name: 'Mã QR chuyển khoản' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Gửi đơn đặt sân' }));
    expect(await screen.findByText('Booking Detail')).toBeInTheDocument();
  });

  it('opens the order only after the server verifies VietQR and returns the booking', async () => {
    const user = userEvent.setup();
    const code = 'SGA1B2C3D4E5F60718';
    const pending = { code, status: 'PENDING', expiresAt: HOLD_EXPIRES };
    let confirmTransfer = () => {};
    const bankResponse = new Promise<void>((resolve) => { confirmTransfer = resolve; });
    const prepare = vi.fn();
    const createBooking = vi.fn();
    server.use(
      http.post('/api/holds/:id/payment', async ({ request }) => {
        prepare(await request.json());
        return HttpResponse.json({
          data: {
            transfer: transferInfo,
            totalPrice: 125000,
            vietQr: { ...pending, automatic: true, payload: 'fixture-vietqr-payload' },
          },
        });
      }),
      http.get(`/api/payments/${code}`, async () => {
        await bankResponse;
        return HttpResponse.json({ data: { ...pending, status: 'PAID', bookingId: 'booking-1' } });
      }),
      http.post('/api/bookings', () => {
        createBooking();
        return HttpResponse.json({ data: { id: 'booking-1' } }, { status: 201 });
      }),
    );

    renderCheckout(storeWithHold());
    await user.type(screen.getByPlaceholderText('0912345678'), '0912345678');
    await user.click(screen.getByTestId('submit-booking'));
    expect(await screen.findByRole('img', { name: 'Mã VietQR chuyển khoản' })).toBeVisible();
    expect(screen.getByText(code)).toBeVisible();
    expect(screen.getByText('Đang chờ xác nhận thanh toán')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Tôi đã chuyển khoản' })).not.toBeInTheDocument();
    expect(screen.queryByText('Booking Detail')).not.toBeInTheDocument();
    expect(prepare).toHaveBeenCalledWith(expect.objectContaining({ contactPhone: '0912345678' }));
    confirmTransfer();
    expect(await screen.findByText('Booking Detail')).toBeInTheDocument();
    expect(createBooking).not.toHaveBeenCalled();
  });

  it('releases the hold exactly once and clears holdId when leaving checkout', async () => {
    const user = userEvent.setup();
    let releases = 0;
    server.use(
      http.delete('/api/holds/:id', () => {
        releases += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const store = storeWithHold();
    renderCheckout(store, true);
    await screen.findByRole('cell', { name: '08:00 – 09:00' });
    expect(releases).toBe(0);
    await user.click(screen.getByTestId('choose-again'));
    expect(await screen.findByText('Venue Detail')).toBeInTheDocument();
    await waitFor(() => expect(releases).toBe(1));
    expect(store.getState().bookingDraft.holdId).toBeNull();
  });

  it('redirects immediately to booking detail on mount when resumed paymentCode is already PAID', async () => {
    const holdPaymentCalled = vi.fn();
    server.use(
      http.get('/api/payments/SGPAID0001', () =>
        HttpResponse.json({
          data: {
            code: 'SGPAID0001',
            status: 'PAID',
            expiresAt: HOLD_EXPIRES,
            bookingId: 'booking-paid-1',
          },
        }),
      ),
      http.post('/api/holds/:id/payment', () => {
        holdPaymentCalled();
        return HttpResponse.json({ data: { transfer: transferInfo, totalPrice: 125000 } });
      }),
    );

    const store = storeWithHold();
    store.dispatch(
      paymentSessionSaved({
        contact: { contactPhone: '0912345678' },
        paymentCode: 'SGPAID0001',
      }),
    );

    renderCheckout(store);
    expect(await screen.findByText('Booking Detail')).toBeInTheDocument();
    expect(holdPaymentCalled).not.toHaveBeenCalled();
    expect(store.getState().bookingDraft.slots).toHaveLength(0);
  });

  it('shows REVIEW warning with code & failureReason and hides copy buttons in sandbox mode', async () => {
    const user = userEvent.setup();
    const code = 'SGREVIEW12345678';
    server.use(
      http.post('/api/holds/:id/payment', () =>
        HttpResponse.json({
          data: {
            transfer: transferInfo,
            totalPrice: 125000,
            vietQr: {
              code,
              status: 'PENDING',
              expiresAt: HOLD_EXPIRES,
              automatic: true,
              sandbox: true,
              payload: 'sandbox-payload',
            },
          },
        }),
      ),
      http.get(`/api/payments/${code}`, () =>
        HttpResponse.json({
          data: {
            code,
            status: 'REVIEW',
            expiresAt: HOLD_EXPIRES,
            failureReason: 'Số tiền chuyển khoản chưa khớp',
          },
        }),
      ),
    );

    renderCheckout(storeWithHold());
    await user.type(screen.getByPlaceholderText('0912345678'), '0912345678');
    await user.click(screen.getByTestId('submit-booking'));

    expect(await screen.findByText('Giao dịch cần chủ sân đối soát')).toBeVisible();
    expect(screen.getByText('Số tiền chuyển khoản chưa khớp')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Sao chép số tài khoản' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sao chép số tiền' })).not.toBeInTheDocument();
  });

  it('explains an expired server hold and prevents retrying the stale hold', async () => {
    const user = userEvent.setup();
    server.use(
      http.post('/api/bookings', () =>
        HttpResponse.json(
          {
            statusCode: 409,
            error: 'Conflict',
            code: 'HOLD_EXPIRED',
            message: 'Giữ chỗ không tồn tại',
            path: '/api/bookings',
            timestamp: new Date().toISOString(),
          },
          { status: 409 },
        ),
      ),
    );
    renderCheckout(storeWithHold());
    await user.type(screen.getByPlaceholderText('0912345678'), '0912345678');
    await user.click(screen.getByTestId('submit-booking'));
    await user.click(await screen.findByRole('button', { name: 'Xác nhận thanh toán' }));
    await waitFor(() => expect(screen.getByTestId('hold-countdown')).toHaveTextContent(/đã hết/i));
    await user.click(screen.getByRole('button', { name: 'Quay lại' }));
    expect(screen.getByTestId('submit-booking')).toBeDisabled();
    expect(screen.queryByText(/vừa bị đặt bởi người khác/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('choose-again')).toBeEnabled();
  });

  it('preserves the server explanation when a slot is unavailable', async () => {
    const user = userEvent.setup();
    server.use(
      http.post('/api/bookings', () =>
        HttpResponse.json(
          {
            statusCode: 409,
            error: 'Conflict',
            code: 'SLOT_UNAVAILABLE',
            message: 'Khung giờ trùng với lịch bảo trì',
            path: '/api/bookings',
            timestamp: new Date().toISOString(),
          },
          { status: 409 },
        ),
      ),
    );
    renderCheckout(storeWithHold());
    await user.type(screen.getByPlaceholderText('0912345678'), '0912345678');
    await user.click(screen.getByTestId('submit-booking'));
    await user.click(await screen.findByRole('button', { name: 'Xác nhận thanh toán' }));
    expect(await screen.findByText('Khung giờ trùng với lịch bảo trì')).toBeInTheDocument();
    expect(screen.queryByText(/vừa bị đặt bởi người khác/i)).not.toBeInTheDocument();
  });

  it.each([
    {
      startAt: '2026-12-01T01:00:00.000Z',
      endAt: '2026-12-01T02:00:00.000Z',
      label: null,
      interval: '08:00 – 09:00',
    },
    {
      startAt: '2026-12-01T16:00:00.000Z',
      endAt: '2026-12-01T17:00:00.000Z',
      label: 'Giờ vàng',
      interval: '23:00 – 00:00 (+1)',
    },
  ])(
    'shows $interval independently of the optional pricing label',
    async ({ startAt, endAt, label, interval }) => {
      const slot = { startAt, endAt, label, price: 100000 };
      server.use(
        http.post('/api/pricing/quote', () =>
          HttpResponse.json({ data: { total: 120000, breakdown: [{ ...slot, price: 120000 }] } }),
        ),
      );
      const store = makeStore();
      store.dispatch(draftStarted({ venue: mockVenue, court: mockCourt, slots: [slot] }));
      renderCheckout(store);
      await screen.findAllByText('120.000 ₫');
      expect(
        screen.getByRole('cell', { name: (name) => name.includes(interval) }),
      ).toBeInTheDocument();
      if (label) expect(await screen.findByText(label)).toBeInTheDocument();
    },
  );
});
