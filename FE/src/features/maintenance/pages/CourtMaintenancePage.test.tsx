import { describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from 'antd';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/test-utils';
import CourtMaintenancePage from './CourtMaintenancePage';

describe('CourtMaintenancePage', () => {
  it.each([{ bookingCodes: ['SG261201ABCD'] }, { bookingCodes: [] }])(
    'shows a reservation or hold conflict returned by the server ($bookingCodes)',
    async ({ bookingCodes }) => {
      server.use(
        http.get('*/api/owner/courts/c1/maintenance', () => HttpResponse.json({ data: [] })),
        http.post('*/api/owner/courts/c1/maintenance', () =>
          HttpResponse.json(
            {
              statusCode: 409,
              error: 'Conflict',
              code: 'MAINTENANCE_CONFLICT',
              message: 'Khung giờ trùng với đơn hoặc giữ chỗ đang hiệu lực',
              path: '/maintenance',
              timestamp: '2026-11-28T00:00:00Z',
              details: { bookingCodes },
            },
            { status: 409 },
          ),
        ),
      );
      renderWithProviders(
        <App>
          <CourtMaintenancePage />
        </App>,
        { path: '/owner/courts/:courtId/maintenance', route: '/owner/courts/c1/maintenance' },
      );
      await userEvent
        .setup()
        .click(await screen.findByRole('button', { name: /Tạo lịch khóa bảo trì/ }));
      if (bookingCodes.length) {
        expect(await screen.findByText(/SG261201ABCD/)).toBeInTheDocument();
      } else {
        expect(
          await screen.findByText(/Khung giờ trùng với đơn hoặc giữ chỗ đang hiệu lực/),
        ).toBeInTheDocument();
      }
    },
  );

  it('shows a query failure instead of an empty successful schedule', async () => {
    server.use(
      http.get('*/api/owner/courts/c1/maintenance', () => new HttpResponse(null, { status: 500 })),
    );
    renderWithProviders(
      <App>
        <CourtMaintenancePage />
      </App>,
      { path: '/owner/courts/:courtId/maintenance', route: '/owner/courts/c1/maintenance' },
    );
    expect(await screen.findByRole('button', { name: /Thử lại/ })).toBeInTheDocument();
    expect(screen.queryByText(/Sân hiện đang hoạt động bình thường/)).not.toBeInTheDocument();
  });

  it('allows overriding an active temporary hold when creating maintenance', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    server.use(
      http.get('*/api/owner/courts/c1/maintenance', () => HttpResponse.json({ data: [] })),
      http.post('*/api/owner/courts/c1/maintenance', async ({ request }) => {
        const body = (await request.json()) as { overrideHolds?: boolean };
        bodies.push(body);
        if (!body.overrideHolds) {
          return HttpResponse.json(
            {
              statusCode: 409,
              error: 'Conflict',
              code: 'MAINTENANCE_CONFLICT',
              message: 'Đang có khách hàng giữ chỗ trong khung giờ này',
              path: '/maintenance',
              timestamp: '2026-11-28T00:00:00Z',
              details: {
                bookingCodes: [],
                hasActiveHold: true,
                holdExpiresAt: '2099-11-28T10:05:00.000Z',
              },
            },
            { status: 409 },
          );
        }
        return HttpResponse.json({
          data: {
            id: 'm-new',
            courtId: 'c1',
            startAt: '2099-11-29T01:00:00.000Z',
            endAt: '2099-11-29T05:00:00.000Z',
            reason: null,
            createdAt: '2099-11-28T00:00:00.000Z',
          },
        });
      }),
    );

    renderWithProviders(
      <App>
        <CourtMaintenancePage />
      </App>,
      { path: '/owner/courts/:courtId/maintenance', route: '/owner/courts/c1/maintenance' },
    );

    await user.click(await screen.findByRole('button', { name: /Tạo lịch khóa bảo trì/ }));
    const overrideButton = await screen.findByRole('button', {
      name: /Ghi đè giữ chỗ tạm & khóa bảo trì/,
    });
    expect(overrideButton).toBeInTheDocument();

    await user.click(overrideButton);
    await waitFor(() =>
      expect(bodies.at(-1)).toMatchObject({ overrideHolds: true }),
    );
  });

  it('opens the edit modal for an upcoming maintenance block and sends PATCH', async () => {
    const user = userEvent.setup();
    let patchPayload: unknown;
    const upcomingBlock = {
      id: 'm1',
      courtId: 'c1',
      startAt: '2099-12-10T01:00:00.000Z',
      endAt: '2099-12-10T05:00:00.000Z',
      reason: 'Thay đèn',
      createdAt: '2099-12-01T00:00:00.000Z',
    };
    server.use(
      http.get('*/api/owner/courts/c1/maintenance', () =>
        HttpResponse.json({ data: [upcomingBlock] }),
      ),
      http.patch('*/api/owner/maintenance/m1', async ({ request }) => {
        patchPayload = await request.json();
        return HttpResponse.json({
          data: { ...upcomingBlock, reason: 'Thay đèn LED mới' },
        });
      }),
    );

    renderWithProviders(
      <App>
        <CourtMaintenancePage />
      </App>,
      { path: '/owner/courts/:courtId/maintenance', route: '/owner/courts/c1/maintenance' },
    );

    await user.click(await screen.findByRole('button', { name: 'Sửa' }));
    const reasonInput = await screen.findByLabelText('Lý do bảo trì');
    expect(reasonInput).toHaveValue('Thay đèn');

    fireEvent.change(reasonInput, { target: { value: 'Thay đèn LED mới' } });
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() =>
      expect(patchPayload).toEqual({
        startAt: '2099-12-10T01:00:00.000Z',
        endAt: '2099-12-10T05:00:00.000Z',
        reason: 'Thay đèn LED mới',
      }),
    );
  }, 15_000);
});
