import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { getErrorMessage } from '@/common/api/errors';
import { getBookingStatusLabel, getRoleLabel, getSportLabel } from '@/common/i18n/labels';
import MainLayout from '@/layouts/MainLayout';
import HomePage from '@/pages/HomePage';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/test-utils';

describe('Full-page language switching', () => {
  beforeEach(() => {
    window.localStorage.clear();
    server.use(
      http.get('/api/meta/locations', () =>
        HttpResponse.json({
          data: [{ city: 'TP.HCM', districts: ['Quận 1'] }],
        }),
      ),
      http.get('/api/venues', () =>
        HttpResponse.json({
          data: {
            items: [
              {
                id: 'v1',
                slug: 'san-demo',
                name: 'Sân Demo',
                address: '123 Lê Lợi',
                district: 'Quận 1',
                city: 'TP.HCM',
                imageUrl: null,
                sports: ['FOOTBALL', 'BADMINTON'],
                minPricePerHour: 150000,
                avgRating: 4.8,
                reviewCount: 12,
                latitude: 10.77,
                longitude: 106.7,
              },
            ],
            page: 1,
            pageSize: 6,
            total: 1,
            totalPages: 1,
          },
        }),
      ),
    );
  });

  it('switches both header and full page content from Vietnamese to English', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <MainLayout>
        <HomePage />
      </MainLayout>,
    );

    expect(await screen.findByText('Sân Demo')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Tìm sân trống/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Sân nổi bật' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('vi');

    await user.click(screen.getByRole('button', { name: 'Đổi ngôn ngữ' }));
    await user.click(await screen.findByText('English'));

    expect(document.documentElement.lang).toBe('en');
    expect(screen.getByRole('heading', { name: /Find open courts/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Featured venues' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Browse by sport' })).toBeInTheDocument();
    expect(screen.getByText('View all')).toBeInTheDocument();
    expect(screen.getByText('View venue')).toBeInTheDocument();
    expect(screen.getByText('12 reviews')).toBeInTheDocument();
    expect(screen.getByText('/hr')).toBeInTheDocument();
  });

  it('provides localized labels and API error messages in English', () => {
    expect(getSportLabel('FOOTBALL', 'en')).toBe('Mini football');
    expect(getRoleLabel('OWNER', 'en')).toBe('Venue owner');
    expect(getBookingStatusLabel('PENDING', 'en')).toBe('Pending');
    expect(
      getErrorMessage(
        {
          statusCode: 409,
          error: 'Conflict',
          code: 'SLOT_ALREADY_BOOKED',
          message: 'Khung giờ đã có người đặt',
          path: '/api/bookings',
          timestamp: '2026-11-17T00:00:00Z',
        },
        'en',
      ),
    ).toBe('The selected time slot was just booked or held by someone else.');
  });
});
