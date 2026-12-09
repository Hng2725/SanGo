import { http, HttpResponse } from 'msw';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/test-utils';
import { server } from '@/test/msw/server';
import { baseApi } from '@/common/api/baseApi';
import { VenueReviews } from '../components/VenueReviews';

describe('VenueReviews', () => {
  it('presents the average and the distribution for all five ratings', async () => {
    server.use(http.get('/api/venues/venue-1/reviews', () => HttpResponse.json({ data: {
      page: 1, pageSize: 10, total: 25, totalPages: 3,
      items: [{ id: 'review-1', rating: 5, comment: 'Sân đẹp', ownerReply: null, user: { fullName: 'Khách' } }],
      summary: { avgRating: 4.8, count: 25, distribution: { 1: 0, 2: 0, 3: 1, 4: 3, 5: 21 } },
    } })));

    renderWithProviders(<VenueReviews venueId="venue-1" />);

    const score = await screen.findByRole('group', { name: 'Điểm đánh giá trung bình' });
    expect(within(score).getByText('4.8')).toBeVisible();

    const distribution = screen.getByRole('list', { name: 'Phân bố đánh giá' });
    const rows = within(distribution).getAllByRole('listitem');
    const expectedRows = [[5, 21, 84], [4, 3, 12], [3, 1, 4], [2, 0, 0], [1, 0, 0]];
    expect(rows).toHaveLength(expectedRows.length);
    expectedRows.forEach(([rating, count, percent], index) => {
      const row = within(rows[index]);
      expect(row.getByText(`${rating} sao`)).toBeVisible();
      expect(row.getByText(String(count))).toBeVisible();
      expect(row.getByRole('progressbar', { name: `Tỷ lệ đánh giá ${rating} sao` }))
        .toHaveAttribute('aria-valuenow', String(percent));
    });
  });

  it('refreshes reviews on all loaded pages after an owner reply', async () => {
    const user = userEvent.setup();
    let replied = false;
    server.use(http.get('/api/venues/venue-1/reviews', ({ request }) => {
      const page = Number(new URL(request.url).searchParams.get('page'));
      return HttpResponse.json({ data: {
        page, pageSize: 10, total: 11, totalPages: 2,
        items: [{ id: `review-${page}`, rating: 4, comment: `Nhận xét trang ${page}`, ownerReply: replied ? `Phản hồi trang ${page}` : null, user: { fullName: 'Khách' } }],
        summary: { avgRating: 4, count: 11, distribution: { 1: 0, 2: 0, 3: 0, 4: 11, 5: 0 } },
      } });
    }));
    const { store } = renderWithProviders(<VenueReviews venueId="venue-1" />);
    expect(await screen.findByText('Nhận xét trang 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Xem thêm' }));
    expect(await screen.findByText('Nhận xét trang 2')).toBeInTheDocument();
    replied = true;
    store.dispatch(baseApi.util.invalidateTags(['Review']));
    await waitFor(() => expect(screen.getByText('Phản hồi chủ sân: Phản hồi trang 1')).toBeInTheDocument());
    expect(await screen.findByText('Phản hồi chủ sân: Phản hồi trang 2')).toBeInTheDocument();
  });

  it('allows an admin to remove a review after confirmation and hides the button for customers', async () => {
    const user = userEvent.setup();
    let deleted = false;
    server.use(
      http.get('/api/venues/venue-1/reviews', () =>
        HttpResponse.json({
          data: {
            page: 1,
            pageSize: 10,
            total: deleted ? 0 : 1,
            totalPages: deleted ? 0 : 1,
            items: deleted
              ? []
              : [{ id: 'review-1', rating: 2, comment: 'Nội dung vi phạm', ownerReply: null, user: { fullName: 'Khách' } }],
            summary: { avgRating: deleted ? 0 : 2, count: deleted ? 0 : 1, distribution: { 1: 0, 2: deleted ? 0 : 1, 3: 0, 4: 0, 5: 0 } },
          },
        }),
      ),
      http.delete('/api/admin/reviews/review-1', () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const customerView = renderWithProviders(<VenueReviews venueId="venue-1" />, {
      preloadedState: {
        auth: {
          user: {
            id: 'cust-1',
            email: 'cust@example.com',
            fullName: 'Khách',
            phone: null,
            role: 'CUSTOMER',
            status: 'ACTIVE',
            ownerStatus: 'NONE',
            ownerNote: null,
            createdAt: '2026-01-01T00:00:00Z',
          },
          accessToken: 'token',
          status: 'authenticated',
        },
      },
    });
    expect(await screen.findByText('Nội dung vi phạm')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xóa đánh giá' })).not.toBeInTheDocument();
    customerView.unmount();

    renderWithProviders(<VenueReviews venueId="venue-1" />, {
      preloadedState: {
        auth: {
          user: {
            id: 'admin-1',
            email: 'admin@example.com',
            fullName: 'Quản trị',
            phone: null,
            role: 'ADMIN',
            status: 'ACTIVE',
            ownerStatus: 'NONE',
            ownerNote: null,
            createdAt: '2026-01-01T00:00:00Z',
          },
          accessToken: 'token',
          status: 'authenticated',
        },
      },
    });

    await user.click(await screen.findByRole('button', { name: 'Xóa đánh giá' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Xóa đánh giá' }));
    expect(await screen.findByText('Chưa có đánh giá.')).toBeInTheDocument();
  });
});
