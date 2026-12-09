import { describe, it, expect } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import userEvent from '@testing-library/user-event';
import type { VenueDetailDto } from '@sango/shared';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/test-utils';
import { VenueDetailPage } from '../pages/VenueDetailPage';

const mockVenueDetail: VenueDetailDto = {
  id: 'v1',
  slug: 'san-bong-hoa-lu',
  name: 'CLB Bóng đá Hoa Lư',
  description: 'Sân cỏ nhân tạo chất lượng cao',
  address: '02 Đinh Tiên Hoàng',
  district: 'Quận 1',
  city: 'TP. Hồ Chí Minh',
  latitude: 10.7878,
  longitude: 106.6997,
  phone: '0901234567',
  imageUrls: ['https://picsum.photos/seed/hoa-lu/800/500'],
  cancelBeforeHours: 2,
  avgRating: 4.8,
  reviewCount: 15,
  createdAt: '2026-11-20T00:00:00.000Z',
  owner: {
    fullName: 'Chủ sân An',
  },
  courts: [
    {
      id: 'c1',
      name: 'Sân 5A',
      sport: 'FOOTBALL',
      basePricePerHour: 200_000,
      priceRules: [],
    },
  ],
  openingHours: [
    { dayOfWeek: 0, isClosed: false, openMinute: 360, closeMinute: 1320 },
    { dayOfWeek: 1, isClosed: false, openMinute: 360, closeMinute: 1320 },
    { dayOfWeek: 2, isClosed: false, openMinute: 360, closeMinute: 1320 },
    { dayOfWeek: 3, isClosed: false, openMinute: 360, closeMinute: 1320 },
    { dayOfWeek: 4, isClosed: false, openMinute: 360, closeMinute: 1320 },
    // Thứ 6 mở qua nửa đêm: 18:00 - 02:00 (+1)
    { dayOfWeek: 5, isClosed: false, openMinute: 1080, closeMinute: 1560 },
    { dayOfWeek: 6, isClosed: false, openMinute: 360, closeMinute: 1320 },
  ],
};

describe('VenueDetailPage', () => {
  it('hiển thị tên cụm sân và giờ mở cửa qua nửa đêm đúng định dạng', async () => {
    server.use(
      http.get('*/api/venues/san-bong-hoa-lu', () => {
        return HttpResponse.json({ data: mockVenueDetail });
      }),
    );

    renderWithProviders(<VenueDetailPage />, {
      route: '/venues/san-bong-hoa-lu',
      path: '/venues/:slug',
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: /CLB Bóng đá Hoa Lư/i })).toBeInTheDocument();
    });

    // Giờ mở cửa qua nửa đêm hiển thị (+1)
    expect(screen.getByText(/18:00 – 02:00 \(\+1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Hủy miễn phí trước giờ chơi 2 giờ/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ảnh kế tiếp' })).not.toBeInTheDocument();
  });

  it('hiển thị "Chưa có đánh giá" thay vì 5.0 khi cụm sân chưa có đánh giá nào', async () => {
    server.use(
      http.get('*/api/venues/san-bong-moi', () =>
        HttpResponse.json({
          data: { ...mockVenueDetail, slug: 'san-bong-moi', avgRating: 0, reviewCount: 0 },
        }),
      ),
    );

    renderWithProviders(<VenueDetailPage />, {
      route: '/venues/san-bong-moi',
      path: '/venues/:slug',
    });

    expect(await screen.findByText('Chưa có đánh giá')).toBeInTheDocument();
    expect(screen.queryByText('5.0')).not.toBeInTheDocument();
  });

  it.each([
    { layout: 'table', desktop: true },
    { layout: 'list', desktop: false },
  ] as const)('hiển thị giá mặc định và các khung đặc biệt ở dạng $layout', async ({ layout, desktop }) => {
    const matchMedia = window.matchMedia;
    window.matchMedia = (query) => ({
      ...matchMedia(query),
      media: query,
      matches: desktop ? query.includes('min-width') : query.includes('max-width'),
    });
    const courts: VenueDetailDto['courts'] = [
      ...mockVenueDetail.courts,
      {
        id: 'c2',
        name: 'Sân 5B',
        sport: 'FOOTBALL',
        basePricePerHour: 150_000,
        priceRules: [
          { id: 'r1', dayType: 'WEEKDAY', startMinute: 1080, endMinute: 1260, pricePerHour: 280_000, label: null },
          { id: 'r2', dayType: 'WEEKEND', startMinute: 1320, endMinute: 1440, pricePerHour: 1_250_000, label: null },
        ],
      },
    ];
    server.use(
      http.get('*/api/venues/san-bong-hoa-lu', () => HttpResponse.json({ data: { ...mockVenueDetail, courts } })),
    );

    try {
      renderWithProviders(<VenueDetailPage />, { route: '/venues/san-bong-hoa-lu', path: '/venues/:slug' });

      const summary = within(await screen.findByRole('region', { name: 'Bảng giá sân con' }));
      expect(summary.getByRole(layout, { name: 'Bảng giá sân con' })).toBeInTheDocument();
      expect(summary.getByText('Sân 5A')).toBeInTheDocument();
      expect(summary.getByText('200.000 ₫')).toBeInTheDocument();
      expect(summary.getByText('Áp dụng giá mặc định cả ngày')).toBeInTheDocument();
      expect(summary.getByText('Sân 5B')).toBeInTheDocument();
      expect(summary.getByText('150.000 ₫')).toBeInTheDocument();
      expect(summary.getByText('Ngày thường')).toBeInTheDocument();
      expect(summary.getByText('18:00 – 21:00')).toBeInTheDocument();
      expect(summary.getByText('280.000 ₫ / giờ')).toBeInTheDocument();
      expect(summary.getByText('Cuối tuần')).toBeInTheDocument();
      expect(summary.getByText('22:00 – 00:00 (+1)')).toBeInTheDocument();
      expect(summary.getByText('1.250.000 ₫ / giờ')).toBeInTheDocument();
    } finally {
      window.matchMedia = matchMedia;
    }
  });

  it('chuyển ảnh bằng nút, phím mũi tên và ảnh thu nhỏ', async () => {
    const user = userEvent.setup();
    const imageUrls = [
      ...mockVenueDetail.imageUrls,
      'https://picsum.photos/seed/hoa-lu-2/800/500',
      'https://picsum.photos/seed/hoa-lu-3/800/500',
    ];
    server.use(
      http.get('*/api/venues/san-bong-hoa-lu', () => {
        return HttpResponse.json({ data: { ...mockVenueDetail, imageUrls } });
      }),
    );

    renderWithProviders(<VenueDetailPage />, {
      route: '/venues/san-bong-hoa-lu',
      path: '/venues/:slug',
    });

    const gallery = within(await screen.findByRole('region', { name: 'Thư viện ảnh' }));
    const previous = gallery.getByRole('button', { name: 'Ảnh trước' });
    const next = gallery.getByRole('button', { name: 'Ảnh kế tiếp' });
    const secondThumbnail = gallery.getByRole('button', { name: 'Chọn ảnh 2' });

    expect(gallery.getByRole('img', { name: 'Ảnh 1 của CLB Bóng đá Hoa Lư' })).toHaveAttribute('src', imageUrls[0]);

    await user.click(next);
    expect(await gallery.findByRole('img', { name: 'Ảnh 2 của CLB Bóng đá Hoa Lư' })).toHaveAttribute('src', imageUrls[1]);
    expect(secondThumbnail).toHaveAttribute('aria-pressed', 'true');

    await user.keyboard('{ArrowRight}');
    expect(await gallery.findByRole('img', { name: 'Ảnh 3 của CLB Bóng đá Hoa Lư' })).toHaveAttribute('src', imageUrls[2]);
    expect(next).toHaveAttribute('aria-disabled', 'true');

    await user.click(previous);
    expect(await gallery.findByRole('img', { name: 'Ảnh 2 của CLB Bóng đá Hoa Lư' })).toBeInTheDocument();

    await user.keyboard('{ArrowLeft}');
    expect(await gallery.findByRole('img', { name: 'Ảnh 1 của CLB Bóng đá Hoa Lư' })).toBeInTheDocument();
    expect(previous).toHaveAttribute('aria-disabled', 'true');

    await user.click(secondThumbnail);
    const secondImage = await gallery.findByRole('img', { name: 'Ảnh 2 của CLB Bóng đá Hoa Lư' });
    await user.click(secondImage);
    const preview = within(await screen.findByRole('dialog'));
    expect(preview.getByRole('img', { name: 'Ảnh 2 của CLB Bóng đá Hoa Lư' })).toHaveAttribute('src', imageUrls[1]);
  });

  it('hiển thị trạng thái không tìm thấy khi slug không tồn tại', async () => {
    server.use(
      http.get('*/api/venues/san-khong-ton-tai', () => {
        return HttpResponse.json(
          {
            statusCode: 404,
            error: 'Not Found',
            code: 'NOT_FOUND',
            message: 'Không tìm thấy cụm sân',
            path: '/api/venues/san-khong-ton-tai',
            timestamp: new Date().toISOString(),
          },
          { status: 404 },
        );
      }),
    );

    renderWithProviders(<VenueDetailPage />, {
      route: '/venues/san-khong-ton-tai',
      path: '/venues/:slug',
    });

    await waitFor(() => {
      expect(
        screen.getByText(/Cụm sân này không tồn tại hoặc đã tạm dừng hoạt động/i),
      ).toBeInTheDocument();
    });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Điều hướng chính' }));
    const navigation = await screen.findByRole('navigation', { name: 'Thanh điều hướng' });
    expect(within(navigation).getByRole('link', { name: 'Tìm sân' })).toHaveAttribute('href', '/venues');
    expect(within(navigation).getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/login');
  });
});
