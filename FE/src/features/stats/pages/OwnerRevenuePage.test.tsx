import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/test-utils';
import OwnerRevenuePage from './OwnerRevenuePage';

vi.mock('../components/RevenueChart', () => ({ default: () => <div>Biểu đồ doanh thu</div> }));
vi.mock('../components/OwnerPaymentSettings', () => ({
  default: ({ onCancel, onSaved }: { onCancel: () => void; onSaved: () => void }) => (
    <><button onClick={onCancel}>Hủy cài đặt</button><button onClick={onSaved}>Đã lưu</button></>
  ),
}));
afterEach(() => vi.useRealTimers());

it('hiển thị tổng doanh thu, giá trị trung bình và chuyển khoảng thời gian', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-08T17:00:00Z'));
  const requests: string[] = [];
  server.use(
    http.get('/api/owner/venues', () => HttpResponse.json({ data: [] })),
    http.get('/api/owner/stats/revenue', ({ request }) => {
      requests.push(new URL(request.url).searchParams.get('from') ?? '');
      return HttpResponse.json({
        data: {
          groupBy: 'day',
          points: [{ period: '2026-12-09', revenue: 600000, bookingCount: 2 }],
          totalRevenue: 600000,
          totalBookings: 2,
          expectedRevenue: 900000,
        },
      });
    }),
  );
  const user = userEvent.setup();
  renderWithProviders(<OwnerRevenuePage />);
  const table = await screen.findByRole('table', { name: 'Doanh thu từng ngày' });
  expect(within(table).getByRole('row', { name: /09\/12\/2026.*600.000/ })).toBeVisible();
  expect(screen.getByText('300.000 ₫')).toBeVisible();
  expect(screen.getByText('900.000 ₫')).toBeVisible();
  expect(requests[0]).toBe('2026-12-03');
  await user.click(screen.getByRole('button', { name: '30 ngày' }));
  await vi.waitFor(() => expect(requests.at(-1)).toBe('2026-11-10'));
  await user.click(screen.getByRole('button', { name: 'Tháng trước' }));
  await vi.waitFor(() => expect(requests.at(-1)).toBe('2026-11-01'));
  await user.click(screen.getByRole('button', { name: 'Mở cài đặt thanh toán' }));
  expect(screen.getByRole('heading', { name: 'Thông tin nhận tiền' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Hủy cài đặt' }));
  expect(screen.getByRole('heading', { name: 'Doanh thu' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Mở cài đặt thanh toán' }));
  await user.click(screen.getByRole('button', { name: 'Đã lưu' }));
  expect(screen.getByRole('heading', { name: 'Doanh thu' })).toBeVisible();
}, 30000);
