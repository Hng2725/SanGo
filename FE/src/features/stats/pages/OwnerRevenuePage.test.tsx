import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { addDaysToDateStr, type RevenueReportDto } from '@sango/shared';
import { http, HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/test-utils';
import OwnerRevenuePage from './OwnerRevenuePage';

vi.mock('../components/OwnerPaymentSettings', () => ({ default: () => null }));
vi.mock('../components/RevenueChart', () => ({ default: () => null }));

afterEach(() => vi.useRealTimers());

it('loads today and the previous six days in Vietnam, including days with no revenue', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-07T17:10:00Z'));
  let requestedRange: Record<string, string> | undefined;
  const points = Array.from({ length: 7 }, (_, index) => ({
    period: addDaysToDateStr('2026-12-02', index),
    revenue: index === 0 ? 250_000 : index === 6 ? 125_000 : 0,
    bookingCount: index === 0 || index === 6 ? 1 : 0,
  }));
  const report: RevenueReportDto = {
    groupBy: 'day',
    points,
    totalRevenue: 375_000,
    totalBookings: 2,
    expectedRevenue: 850_000,
  };
  server.use(
    http.get('/api/owner/stats/revenue', ({ request }) => {
      requestedRange = Object.fromEntries(new URL(request.url).searchParams);
      return HttpResponse.json({ data: report });
    }),
  );

  renderWithProviders(<OwnerRevenuePage />);

  const table = await screen.findByRole('table', { name: 'Doanh thu từng ngày' });
  expect(requestedRange).toEqual({ from: '2026-12-02', to: '2026-12-08', groupBy: 'day' });
  expect(screen.getByText('375.000 ₫')).toBeVisible();
  expect(screen.getByText('850.000 ₫')).toBeVisible();
  expect(screen.getByText('Từ tất cả đơn đã xác nhận sắp tới')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Cài đặt chuyển khoản' })).toHaveAttribute('href', '#payment-settings');
  expect(within(table).getByRole('columnheader', { name: 'Số đơn' })).toBeVisible();
  expect(within(table).getAllByRole('row')).toHaveLength(8);
  expect(within(table).getByRole('row', { name: /02\/12\/2026.*250.000 ₫/ })).toBeVisible();
  expect(within(table).getByRole('row', { name: /03\/12\/2026.*0 ₫/ })).toBeVisible();
  expect(within(table).getByRole('row', { name: /08\/12\/2026.*125.000 ₫/ })).toBeVisible();
});

it.each([
  [100_000, 'Tăng 25% so với cùng kỳ tháng trước'],
  [250_000, 'Giảm 50% so với cùng kỳ tháng trước'],
  [125_000, 'Không đổi (0%) so với cùng kỳ tháng trước'],
  [0, 'Cùng kỳ tháng trước chưa có doanh thu để so sánh'],
])('shows the change for a previous same-period revenue of %d', async (priorRevenue, expected) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-07T17:10:00Z'));
  const requests: Record<string, string>[] = [];
  server.use(
    http.get('/api/owner/stats/revenue', ({ request }) => {
      const params = Object.fromEntries(new URL(request.url).searchParams);
      requests.push(params);
      const points = [
        { period: '2026-11-08', revenue: priorRevenue, bookingCount: priorRevenue ? 1 : 0 },
        { period: '2026-11-09', revenue: 500_000, bookingCount: 1 },
        { period: '2026-12-01', revenue: 125_000, bookingCount: 1 },
      ].filter(({ period }) => period >= params.from && period <= params.to);
      return HttpResponse.json({
        data: {
          groupBy: 'day',
          points,
          totalRevenue: points.reduce((sum, point) => sum + point.revenue, 0),
          totalBookings: points.reduce((sum, point) => sum + point.bookingCount, 0),
          expectedRevenue: 0,
        } satisfies RevenueReportDto,
      });
    }),
  );

  const user = userEvent.setup();
  renderWithProviders(<OwnerRevenuePage />);
  await screen.findByRole('table', { name: 'Doanh thu từng ngày' });
  await user.click(screen.getByRole('button', { name: 'Tháng này' }));

  expect(await screen.findByText(expected)).toBeVisible();
  expect(screen.getByText('125.000 ₫', { selector: 'dd' })).toBeVisible();
  expect(screen.getByText('01/11/2026 – 08/11/2026', { exact: false })).toBeVisible();
  expect(requests.at(-1)).toEqual({ from: '2026-11-01', to: '2026-12-08', groupBy: 'day' });
});

it('uses the end of the previous month when it has fewer days', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-03-31T12:00:00Z'));
  server.use(
    http.get('/api/owner/stats/revenue', () => HttpResponse.json({
      data: {
        groupBy: 'day', points: [], totalRevenue: 0, totalBookings: 0, expectedRevenue: 0,
      } satisfies RevenueReportDto,
    })),
  );

  const user = userEvent.setup();
  renderWithProviders(<OwnerRevenuePage />);
  await user.click(screen.getByRole('button', { name: 'Tháng này' }));

  expect(await screen.findByText('01/02/2026 – 28/02/2026', { exact: false })).toBeVisible();
  expect(screen.getByText('Chưa ghi nhận doanh thu trong khoảng này.')).toBeVisible();
});

it('lets the owner retry after a request fails and refresh the recovered report', async () => {
  let calls = 0;
  server.use(
    http.get('/api/owner/stats/revenue', () => {
      calls += 1;
      if (calls === 1) return HttpResponse.json({ message: 'Lỗi báo cáo' }, { status: 503 });
      return HttpResponse.json({
        data: {
          groupBy: 'day', points: [], totalRevenue: 0, totalBookings: 0,
          expectedRevenue: calls === 2 ? 200_000 : 300_000,
        } satisfies RevenueReportDto,
      });
    }),
  );

  const user = userEvent.setup();
  renderWithProviders(<OwnerRevenuePage />);
  await user.click(await screen.findByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByText('200.000 ₫')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Làm mới' }));
  expect(await screen.findByText('300.000 ₫')).toBeVisible();
});
