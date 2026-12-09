import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router';
import { App } from 'antd';
import NewRecurringPage from '../pages/NewRecurringPage';

const preview = vi.fn();
const create = vi.fn();
const getPayment = vi.fn();
const getCheckout = vi.fn();
const releaseHolds = vi.fn(() => Object.assign(Promise.resolve({}), { unwrap: async () => undefined }));
const viewport = vi.hoisted(() => ({ mobile: false }));

const previewData = {
  venueName: 'Cụm sân ABC',
  venueSlug: 'cum-san-abc',
  courtName: 'Sân 1',
  sport: 'TENNIS',
  items: [
    { date: '2026-12-14', available: true, reason: null, price: 300_000 },
    { date: '2026-12-21', available: true, reason: null, price: 300_000 },
    { date: '2026-12-28', available: false, reason: 'BOOKED', price: null },
  ],
  totalAvailablePrice: 600_000,
};

vi.mock('@/common/hooks/useMediaQuery', () => ({ useMediaQuery: () => viewport.mobile }));

vi.mock('../api/recurringApi', () => ({
  usePreviewRecurringMutation: () => [preview, { data: previewData, isLoading: false }],
  useCreateRecurringMutation: () => [create, { isLoading: false }],
  useGetRecurringCheckoutMutation: () => [getCheckout, { isLoading: false }],
  useGetRecurringPaymentMutation: () => [getPayment, { isLoading: false }],
  useReleaseRecurringHoldsMutation: () => [releaseHolds, { isLoading: false }],
}));

describe('NewRecurringPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    viewport.mobile = false;
    getCheckout.mockReturnValue({
      unwrap: async () => ({
        venueName: 'Cụm sân ABC',
        courtName: 'Sân 1',
        totalPrice: 600_000,
        availableDates: ['2026-12-14', '2026-12-21'],
        skippedDates: ['2026-12-28'],
        transfer: null,
        vietQr: undefined,
      }),
    });
    getPayment.mockReturnValue({ unwrap: async () => ({
      venueName: 'Cụm sân ABC', courtName: 'Sân 1', totalPrice: 600_000,
      availableDates: ['2026-12-14', '2026-12-21'], skippedDates: ['2026-12-28'],
      holdIds: ['hold-1', 'hold-2'], expiresAt: new Date(Date.now() + 300_000).toISOString(), transfer: null,
    }) });
  });
  it('hiển thị ngày bị trùng trong bảng xem trước', () => {
    render(
      <MemoryRouter
        initialEntries={[
          '/me/recurring/new?courtId=court-1&date=2026-12-14&startMinute=600&slotCount=1',
        ]}
      >
        <App>
          <NewRecurringPage />
        </App>
      </MemoryRouter>,
    );
    expect(screen.getByText(/Bỏ qua.*Đã có người đặt hoặc giữ chỗ/)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Đặt sân theo tháng' }),
    ).toBeInTheDocument();
    expect(screen.getByText('28/12/2026')).toBeInTheDocument();
    expect(screen.getByText('600.000 ₫')).toBeInTheDocument();
  });

  it('cho phép bỏ chọn buổi còn trống và tính lại tổng tiền', async () => {
    const user = userEvent.setup();
    getPayment.mockReturnValue({ unwrap: async () => ({
      venueName: 'Cụm sân ABC', courtName: 'Sân 1', totalPrice: 300_000,
      availableDates: ['2026-12-14'], skippedDates: ['2026-12-21', '2026-12-28'],
      holdIds: ['selected-hold'], expiresAt: new Date(Date.now() + 300_000).toISOString(), transfer: null,
    }) });
    render(<MemoryRouter initialEntries={['/me/recurring/new?courtId=court-1&date=2026-12-14&startMinute=600&slotCount=1']}><App><NewRecurringPage /></App></MemoryRouter>);
    await user.click(screen.getByRole('checkbox', { name: 'Chọn buổi 21/12/2026' }));
    expect(screen.getByText('300.000 ₫', { selector: 'strong' })).toBeVisible();
    expect(screen.getByText('Tổng cộng · 1 buổi')).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'Chọn buổi 28/12/2026' })).toBeDisabled();
    await user.type(screen.getByRole('textbox', { name: /Số điện thoại/ }), '0912345678');
    await user.click(screen.getByRole('button', { name: 'Xác nhận đặt sân' }));
    await waitFor(() => expect(getPayment).toHaveBeenCalledWith(expect.objectContaining({
      expectedDates: ['2026-12-14'], expectedTotalPrice: 300_000,
    })));
  });

  it('hiển thị tháng của ngày được chọn và thông báo thời điểm giữ chỗ', async () => {
    render(<MemoryRouter initialEntries={['/me/recurring/new?courtId=court-1&date=2026-12-14&startMinute=600&slotCount=1']}><App><NewRecurringPage /></App></MemoryRouter>);
    expect(screen.getByText('12/2026')).toBeVisible();
    expect(screen.queryByLabelText('Tháng đặt sân')).not.toBeInTheDocument();
    expect(await screen.findByText(/Thời gian giữ chỗ còn lại/)).toBeVisible();
    await waitFor(() => expect(preview).toHaveBeenCalledWith(expect.objectContaining({ firstDate: '2026-12-14', weeks: 3 })));
  });

  it('đánh dấu số điện thoại bắt buộc và nhắc nhập khi bỏ trống', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter
        initialEntries={[
          '/me/recurring/new?courtId=court-1&date=2026-12-01&startMinute=600&slotCount=1',
        ]}
      >
        <App>
          <NewRecurringPage />
        </App>
      </MemoryRouter>,
    );
    const phone = screen.getByRole('textbox', { name: /Số điện thoại/ });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Xác nhận đặt sân' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Xác nhận đặt sân' }));

    await waitFor(() =>
      expect(screen.getByText('Vui lòng nhập số điện thoại trước khi đặt sân')).toBeVisible(),
    );
    expect(phone).toBeRequired();
    expect(create).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();

    await user.type(phone, '123');
    await user.click(screen.getByRole('button', { name: 'Xác nhận đặt sân' }));
    await waitFor(() => expect(screen.getByText('Số điện thoại không hợp lệ')).toBeVisible());
    expect(create).not.toHaveBeenCalled();
  });

  it('hiển thị thông tin chuyển khoản rồi mới tạo chuỗi tại bước xác nhận', { timeout: 15_000 }, async () => {
    const user = userEvent.setup();
    getCheckout.mockReturnValue({
      unwrap: async () => ({
        venueName: 'Cụm sân ABC',
        courtName: 'Sân 1',
        totalPrice: 600_000,
        availableDates: ['2026-12-14', '2026-12-21'],
        skippedDates: ['2026-12-28'],
        transfer: { accountNumber: '0012345678', bankName: 'Vietcombank' },
      }),
    });
    getPayment.mockReturnValue({
      unwrap: async () => ({
        venueName: 'Cụm sân ABC',
        courtName: 'Sân 1',
        totalPrice: 600_000,
        availableDates: ['2026-12-14', '2026-12-21'],
        skippedDates: ['2026-12-28'],
        holdIds: ['hold-1', 'hold-2'],
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
        transfer: {
          accountNumber: '0012345678',
          bankName: 'Vietcombank',
        },
      }),
    });
    create.mockReturnValue({ unwrap: async () => ({ created: [{ id: 'one' }, { id: 'two' }] }) });
    render(
      <MemoryRouter
        initialEntries={[
          '/me/recurring/new?courtId=court-1&date=2026-12-14&startMinute=600&slotCount=1',
        ]}
      >
        <App>
          <Routes>
            <Route path="/me/recurring/new" element={<NewRecurringPage />} />
            <Route path="/me/recurring" element={<div>Danh sách lịch cố định</div>} />
          </Routes>
        </App>
      </MemoryRouter>,
    );
    await user.type(screen.getByRole('textbox', { name: /Số điện thoại/ }), '0912345678');
    await user.type(screen.getByRole('textbox', { name: 'Ghi chú' }), 'Đặt sân hàng tuần');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Xác nhận đặt sân' })).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: 'Xác nhận đặt sân' }));

    expect(await screen.findByRole('heading', { name: 'Thanh toán chuyển khoản' })).toBeVisible();
    expect(screen.getByText('600.000 ₫')).toBeVisible();
    expect(screen.getByText(/Thời gian giữ chỗ còn lại/)).toBeVisible();
    expect(screen.getByText('0012345678')).toBeVisible();
    expect(create).not.toHaveBeenCalled();
    expect(getPayment).toHaveBeenCalledWith({
      courtId: 'court-1',
      firstDate: '2026-12-14',
      startMinute: 600,
      slotCount: 1,
      weeks: 3,
      skipConflicts: true,
      expectedDates: ['2026-12-14', '2026-12-21'],
      expectedTotalPrice: 600_000,
    });

    await user.click(screen.getByRole('button', { name: 'Quay lại' }));
    await waitFor(() => expect(releaseHolds).toHaveBeenCalledWith(['hold-1', 'hold-2']));
    expect(screen.getByRole('textbox', { name: /Số điện thoại/ })).toHaveValue('0912345678');
    expect(screen.getByRole('textbox', { name: 'Ghi chú' })).toHaveValue('Đặt sân hàng tuần');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Xác nhận đặt sân' })).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: 'Xác nhận đặt sân' }));
    await user.click(await screen.findByRole('button', { name: 'Gửi lịch đặt cố định' }));
    expect(await screen.findByText('Danh sách lịch cố định')).toBeVisible();
    expect(create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        contactPhone: '0912345678',
        note: 'Đặt sân hàng tuần',
        expectedTotalPrice: 600_000,
        expectedDates: ['2026-12-14', '2026-12-21'],
        holdIds: ['hold-1', 'hold-2'],
      }),
    );
  });

  it('chặn gửi đơn và ẩn thông tin chuyển khoản khi giữ chỗ hết hạn', async () => {
    getPayment.mockReturnValue({
      unwrap: async () => ({
        ...previewData,
        totalPrice: 600_000,
        availableDates: ['2026-12-14', '2026-12-21'],
        skippedDates: [],
        holdIds: ['expired-1', 'expired-2'],
        expiresAt: new Date(Date.now() - 1000).toISOString(),
        transfer: { accountNumber: '0012345678' },
      }),
    });
    render(
      <MemoryRouter
        initialEntries={[
          '/me/recurring/new?courtId=court-1&date=2026-12-14&startMinute=600&slotCount=1',
        ]}
      >
        <App>
          <NewRecurringPage />
        </App>
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Giữ chỗ đã hết hạn/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Xác nhận đặt sân' })).toBeDisabled();
    expect(screen.queryByText('0012345678')).not.toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('gửi phút qua đêm cùng ngày hoạt động từ liên kết lịch sân sang preview', async () => {
    render(
      <MemoryRouter
        initialEntries={[
          '/me/recurring/new?courtId=court-1&date=2026-11-30&startMinute=1500&slotCount=2',
        ]}
      >
        <App>
          <NewRecurringPage />
        </App>
      </MemoryRouter>,
    );
    await waitFor(() =>
      expect(preview).toHaveBeenCalledWith({
        courtId: 'court-1',
        firstDate: '2026-11-30',
        startMinute: 1500,
        slotCount: 2,
        weeks: 1,
      }),
    );
  });

  it('dùng danh sách preview trên mobile và tóm tắt đúng giờ qua đêm', () => {
    viewport.mobile = true;
    render(
      <MemoryRouter
        initialEntries={[
          '/me/recurring/new?courtId=court-1&date=2026-11-30&startMinute=1500&slotCount=2',
        ]}
      >
        <App>
          <NewRecurringPage />
        </App>
      </MemoryRouter>,
    );
    expect(screen.getByRole('list', { name: 'Các tuần đặt cố định' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText(/01:00.*\+1.*03:00.*\+1/)).toBeInTheDocument();
  });
});
