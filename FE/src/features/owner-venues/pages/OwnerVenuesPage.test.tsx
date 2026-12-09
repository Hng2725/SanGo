import { App, ConfigProvider } from 'antd';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import type { OwnerVenueDetailDto, VenueDto } from '@sango/shared';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/test-utils';
import OwnerVenuesPage from './OwnerVenuesPage';

it('mở lại cụm sân đã ẩn và cập nhật trạng thái trên thẻ', async () => {
  const venue: VenueDto = {
    id: 'v1',
    slug: 'hoa-lu',
    name: 'Cụm sân Hoa Lư',
    description: null,
    address: '02 Đinh Tiên Hoàng',
    district: 'Quận 1',
    city: 'TP.HCM',
    latitude: null,
    longitude: null,
    phone: null,
    imageUrls: ['https://example.com/court.jpg'],
    cancelBeforeHours: 2,
    status: 'HIDDEN',
    avgRating: 0,
    reviewCount: 0,
    createdAt: '2026-12-04T00:00:00Z',
  };
  server.use(
    http.get('*/api/owner/venues', () => HttpResponse.json({ data: [venue] })),
    http.patch('*/api/owner/venues/v1/reopen', () => {
      venue.status = 'ACTIVE';
      return new HttpResponse(null, { status: 204 });
    }),
  );

  const user = userEvent.setup();
  renderWithProviders(
    <App>
      <OwnerVenuesPage />
    </App>,
  );

  expect(await screen.findByText('Tạm ẩn')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Mở lại' }));
  expect(await screen.findByText('Đang hoạt động')).toBeVisible();
  expect(screen.getByRole('button', { name: /Ẩn sân/ })).toBeVisible();
});

it('hiển thị hộp thoại nổi xem chi tiết cụm sân khi bấm "Xem sân" thay vì mở trang mới', async () => {
  const venue: VenueDto = {
    id: 'v2',
    slug: 'phu-tho',
    name: 'Cụm sân Phú Thọ',
    description: 'Sân cỏ nhân tạo chất lượng cao',
    address: '01 Lữ Gia',
    district: 'Quận 11',
    city: 'TP.HCM',
    latitude: null,
    longitude: null,
    phone: '0909123456',
    imageUrls: ['https://example.com/phu-tho.jpg'],
    cancelBeforeHours: 4,
    status: 'ACTIVE',
    avgRating: 4.8,
    reviewCount: 12,
    createdAt: '2026-12-04T00:00:00Z',
  };
  const detail: OwnerVenueDetailDto = {
    ...venue,
    courts: [
      {
        id: 'c1',
        venueId: 'v2',
        name: 'Sân 5A',
        sport: 'FOOTBALL',
        basePricePerHour: 250_000,
        isActive: true,
        createdAt: '2026-12-04T00:00:00Z',
      },
    ],
    openingHours: [
      { dayOfWeek: 1, isClosed: false, openMinute: 360, closeMinute: 1320 },
      { dayOfWeek: 2, isClosed: false, openMinute: 360, closeMinute: 1320 },
      { dayOfWeek: 3, isClosed: false, openMinute: 360, closeMinute: 1320 },
      { dayOfWeek: 4, isClosed: false, openMinute: 360, closeMinute: 1320 },
      { dayOfWeek: 5, isClosed: false, openMinute: 1080, closeMinute: 1560 },
      { dayOfWeek: 6, isClosed: false, openMinute: 360, closeMinute: 1320 },
      { dayOfWeek: 0, isClosed: true, openMinute: 360, closeMinute: 1320 },
    ],
  };

  server.use(
    http.get('*/api/owner/venues', () => HttpResponse.json({ data: [venue] })),
    http.get('*/api/owner/venues/v2', () => HttpResponse.json({ data: detail })),
  );

  const user = userEvent.setup();
  renderWithProviders(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <OwnerVenuesPage />
      </App>
    </ConfigProvider>,
  );

  const viewButton = await screen.findByRole('button', { name: /Xem sân/ });
  expect(viewButton.closest('a')).toBeNull();

  await user.click(viewButton);

  const dialog = await screen.findByRole('dialog');
  expect(await within(dialog).findByText('Sân 5A')).toBeVisible();
  expect(within(dialog).getByText('Sân cỏ nhân tạo chất lượng cao')).toBeVisible();
  expect(within(dialog).getByText('18:00 – 02:00 (+1)')).toBeVisible();
  expect(within(dialog).getByText('Nghỉ')).toBeVisible();

  await user.click(within(dialog).getByRole('button', { name: 'Đóng' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

it('hiển thị thông báo lỗi thay vì trạng thái trống khi tải danh sách cụm sân thất bại', async () => {
  server.use(http.get('*/api/owner/venues', () => new HttpResponse(null, { status: 500 })));

  renderWithProviders(
    <App>
      <OwnerVenuesPage />
    </App>,
  );

  expect(await screen.findByText('Không thể tải danh sách cụm sân')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  expect(screen.queryByText(/Bạn chưa có cụm sân nào/)).not.toBeInTheDocument();
});
