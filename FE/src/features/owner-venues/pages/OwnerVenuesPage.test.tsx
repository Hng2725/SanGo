import { App } from 'antd';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import type { VenueDto } from '@sango/shared';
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
