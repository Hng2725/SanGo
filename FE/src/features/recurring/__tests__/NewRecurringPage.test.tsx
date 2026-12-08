import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router';
import { App } from 'antd';
import NewRecurringPage from '../pages/NewRecurringPage';

const preview = vi.fn();
const create = vi.fn();
const getPayment = vi.fn();
const viewport = vi.hoisted(() => ({ mobile: false }));

vi.mock('@/common/hooks/useMediaQuery', () => ({ useMediaQuery: () => viewport.mobile }));

vi.mock('../api/recurringApi', () => ({
  usePreviewRecurringMutation: () => [preview, { data: { items: [{ date: '2026-12-01', startAt: '2026-12-01T10:00:00Z', endAt: '2026-12-01T11:00:00Z', available: false, reason: 'BOOKED', price: null }], totalAvailablePrice: 0 }, isLoading: false }],
  useCreateRecurringMutation: () => [create, { isLoading: false }],
  useGetRecurringPaymentMutation: () => [getPayment, { isLoading: false }],
}));

describe('NewRecurringPage', () => {
  beforeEach(() => { vi.clearAllMocks(); viewport.mobile = false; });
  it('hiển thị ngày bị trùng trong bảng xem trước', () => {
    render(<MemoryRouter initialEntries={['/me/recurring/new?courtId=court-1&date=2026-12-01&startMinute=600&slotCount=1']}><App><NewRecurringPage /></App></MemoryRouter>);
    expect(screen.getByText('Đã có người đặt hoặc giữ chỗ')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Đặt cố định hàng tuần' })).toBeInTheDocument();
    expect(screen.getByText('01/12/2026')).toBeInTheDocument();
    expect(screen.getByText('Tổng tiền: 0 ₫')).toBeInTheDocument();
  });

  it('đánh dấu số điện thoại bắt buộc và nhắc nhập khi bỏ trống', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/me/recurring/new?courtId=court-1&date=2026-12-01&startMinute=600&slotCount=1']}>
        <App><NewRecurringPage /></App>
      </MemoryRouter>,
    );
    const phone = screen.getByRole('textbox', { name: /Số điện thoại/ });
    await user.click(screen.getByRole('button', { name: 'Đặt cố định' }));

    await waitFor(() => expect(screen.getByText('Vui lòng nhập số điện thoại trước khi đặt sân')).toBeVisible());
    expect(phone).toBeRequired();
    expect(create).not.toHaveBeenCalled();
    expect(getPayment).not.toHaveBeenCalled();

    await user.type(phone, '123');
    await user.click(screen.getByRole('button', { name: 'Đặt cố định' }));
    await waitFor(() => expect(screen.getByText('Số điện thoại không hợp lệ')).toBeVisible());
    expect(create).not.toHaveBeenCalled();
  });

  it('hiển thị thông tin chuyển khoản rồi mới tạo chuỗi tại bước xác nhận', async () => {
    const user = userEvent.setup();
    getPayment.mockReturnValue({
      unwrap: async () => ({
        venueName: 'Cụm sân ABC',
        courtName: 'Sân 1',
        totalPrice: 600_000,
        availableDates: ['2026-12-14', '2026-12-21'],
        skippedDates: [],
        transfer: {
          accountNumber: '0012345678',
          bankName: 'Vietcombank',
          qrImageDataUrl: 'data:image/png;base64,AA==',
        },
      }),
    });
    create.mockReturnValue({ unwrap: async () => ({}) });
    render(
      <MemoryRouter initialEntries={['/me/recurring/new?courtId=court-1&date=2026-12-14&startMinute=600&slotCount=1']}>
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
    await user.click(screen.getByRole('button', { name: 'Đặt cố định' }));

    expect(await screen.findByRole('heading', { name: 'Thanh toán chuyển khoản' })).toBeVisible();
    expect(screen.getByText('600.000 ₫')).toBeVisible();
    expect(screen.getByText('0012345678')).toBeVisible();
    expect(screen.getByRole('img', { name: 'Mã QR chuyển khoản' })).toBeVisible();
    expect(create).not.toHaveBeenCalled();
    expect(getPayment).toHaveBeenCalledWith({
      courtId: 'court-1',
      firstDate: '2026-12-14',
      startMinute: 600,
      slotCount: 1,
      weeks: 2,
      skipConflicts: false,
    });

    await user.click(screen.getByRole('button', { name: 'Quay lại' }));
    expect(screen.getByRole('textbox', { name: /Số điện thoại/ })).toHaveValue('0912345678');
    expect(screen.getByRole('textbox', { name: 'Ghi chú' })).toHaveValue('Đặt sân hàng tuần');
    await user.click(screen.getByRole('button', { name: 'Đặt cố định' }));
    await user.click(await screen.findByRole('button', { name: 'Xác nhận thanh toán' }));
    expect(await screen.findByText('Danh sách lịch cố định')).toBeVisible();
    expect(create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      contactPhone: '0912345678',
      note: 'Đặt sân hàng tuần',
      expectedTotalPrice: 600_000,
      expectedDates: ['2026-12-14', '2026-12-21'],
    }));
  });

  it('gửi phút qua đêm cùng ngày hoạt động từ liên kết lịch sân sang preview', async () => {
    render(<MemoryRouter initialEntries={['/me/recurring/new?courtId=court-1&date=2026-11-30&startMinute=1500&slotCount=2']}><App><NewRecurringPage /></App></MemoryRouter>);
    await waitFor(() => expect(preview).toHaveBeenCalledWith({ courtId: 'court-1', firstDate: '2026-11-30', startMinute: 1500, slotCount: 2, weeks: 2 }));
  });

  it('dùng danh sách preview trên mobile và tóm tắt đúng giờ qua đêm', () => {
    viewport.mobile = true;
    render(<MemoryRouter initialEntries={['/me/recurring/new?courtId=court-1&date=2026-11-30&startMinute=1500&slotCount=2']}><App><NewRecurringPage /></App></MemoryRouter>);
    expect(screen.getByRole('list', { name: 'Các tuần đặt cố định' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText(/01:00.*\+1.*03:00.*\+1/)).toBeInTheDocument();
  });
});
