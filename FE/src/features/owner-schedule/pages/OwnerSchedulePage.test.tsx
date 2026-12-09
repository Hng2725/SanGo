import { expect, it } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { startOfWeekDateStr, toVnParts } from '@sango/shared';
import { renderWithProviders } from '@/test/test-utils';
import { server } from '@/test/msw/server';
import OwnerSchedulePage from './OwnerSchedulePage';

it('allows dragging the owner grid without opening the booking and opens it on a click', async () => {
  const weekStart = startOfWeekDateStr(toVnParts(new Date()).dateStr);
  const startAt = `${weekStart}T01:00:00.000Z`;
  let requestedBooking = '';
  server.use(
    http.get('/api/owner/venues', () =>
      HttpResponse.json({ data: [{ id: 'venue-1', name: 'Cụm A' }] }),
    ),
    http.get('/api/owner/venues/venue-1', () =>
      HttpResponse.json({
        data: { courts: [{ id: 'court-1', name: 'Sân 1', sport: 'FOOTBALL', isActive: true }] },
      }),
    ),
    http.get('/api/courts/court-1/availability', () =>
      HttpResponse.json({
        data: {
          court: { id: 'court-1', name: 'Sân 1', sport: 'FOOTBALL' },
          weekStart,
          days: [
            {
              date: weekStart,
              isClosed: false,
              slots: [
                {
                  startAt,
                  endAt: `${weekStart}T02:00:00.000Z`,
                  minuteOfDay: 480,
                  status: 'BOOKED',
                  price: 150000,
                  label: null,
                  booking: {
                    id: 'booking-1',
                    code: 'SGTEST',
                    status: 'PENDING',
                    customerName: 'Khách An',
                  },
                },
                {
                  startAt: `${weekStart}T02:00:00.000Z`,
                  endAt: `${weekStart}T03:00:00.000Z`,
                  minuteOfDay: 540,
                  status: 'BOOKED',
                  price: 150000,
                  label: null,
                  booking: {
                    id: 'booking-1',
                    code: 'SGTEST',
                    status: 'PENDING',
                    customerName: 'Khách An',
                  },
                },
                {
                  startAt: `${weekStart}T03:00:00.000Z`,
                  endAt: `${weekStart}T04:00:00.000Z`,
                  minuteOfDay: 600,
                  status: 'AVAILABLE',
                  price: 150000,
                  label: null,
                },
              ],
            },
          ],
        },
      }),
    ),
    http.get('/api/bookings/:id', ({ params }) => {
      requestedBooking = String(params.id);
      return HttpResponse.json({
        data: {
          id: 'booking-1',
          code: 'SGTEST',
          status: 'PENDING',
          court: { name: 'Sân 1' },
          venue: { name: 'Cụm A' },
          customer: { fullName: 'Khách An' },
          contactPhone: '0901234567',
          startAt,
          endAt: `${weekStart}T02:00:00.000Z`,
          totalPrice: 150000,
          allowedActions: [],
        },
      });
    }),
  );
  renderWithProviders(<OwnerSchedulePage />);
  const slot = await screen.findByRole(
    'button',
    { name: /Khung 08:00 - Khách An - Chờ xác nhận/ },
    { timeout: 5000 },
  );
  expect(screen.getAllByRole('button', { name: /Khách An/ })).toHaveLength(2);
  expect(screen.getAllByText('Chờ xác nhận').length).toBeGreaterThanOrEqual(1);
  const viewport = screen.getByRole('region', { name: 'Lịch sân theo tuần' });
  Object.defineProperties(viewport, {
    clientWidth: { value: 480 },
    scrollWidth: { value: 880 },
  });

  fireEvent.pointerDown(slot, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 200 });
  fireEvent.pointerMove(slot, { pointerId: 1, pointerType: 'mouse', clientX: 130 });
  fireEvent.pointerUp(slot, { pointerId: 1, pointerType: 'mouse', clientX: 130 });
  fireEvent.click(slot, { detail: 1 });

  expect(viewport.scrollLeft).toBe(70);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  await userEvent.setup().click(slot);
  expect(await screen.findByText('SGTEST')).toBeInTheDocument();
  expect(requestedBooking).toBe('booking-1');
  expect(screen.getByRole('heading', { level: 1, name: 'Lịch sân' })).toBeInTheDocument();
});

it('displays KPI strip, highlights searched customer, and submits walk-in booking from an available future slot', async () => {
  const user = userEvent.setup();
  const futureDate = '2099-12-07';
  const weekStart = startOfWeekDateStr(toVnParts(new Date()).dateStr);
  let walkInPayload: Record<string, unknown> | null = null;

  server.use(
    http.get('/api/owner/venues', () =>
      HttpResponse.json({ data: [{ id: 'venue-1', name: 'Cụm A' }] }),
    ),
    http.get('/api/owner/venues/venue-1', () =>
      HttpResponse.json({
        data: { courts: [{ id: 'court-1', name: 'Sân 1', sport: 'FOOTBALL', isActive: true }] },
      }),
    ),
    http.get('/api/courts/court-1/availability', () =>
      HttpResponse.json({
        data: {
          court: { id: 'court-1', name: 'Sân 1', sport: 'FOOTBALL' },
          weekStart,
          days: [
            {
              date: futureDate,
              isClosed: false,
              slots: [
                {
                  startAt: `${futureDate}T01:00:00.000Z`,
                  endAt: `${futureDate}T02:00:00.000Z`,
                  minuteOfDay: 480,
                  status: 'BOOKED',
                  price: 150000,
                  label: null,
                  booking: {
                    id: 'booking-1',
                    code: 'SGWALK1',
                    status: 'PENDING',
                    customerName: 'Trần Minh',
                  },
                },
                {
                  startAt: `${futureDate}T02:00:00.000Z`,
                  endAt: `${futureDate}T03:00:00.000Z`,
                  minuteOfDay: 540,
                  status: 'AVAILABLE',
                  price: 200000,
                  label: null,
                },
              ],
            },
          ],
        },
      }),
    ),
    http.post('/api/owner/bookings/walk-in', async ({ request }) => {
      walkInPayload = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json({ data: { id: 'walkin-1', code: 'SGWALK2' } }, { status: 201 });
    }),
  );

  renderWithProviders(<OwnerSchedulePage />);

  expect(await screen.findByText('50%')).toBeInTheDocument();
  expect(screen.getByText('150.000 ₫')).toBeInTheDocument();

  const searchInput = screen.getByLabelText('Tìm khách / mã đơn');
  await user.type(searchInput, 'tran minh');
  expect(await screen.findByText('1 đơn khớp')).toBeInTheDocument();
  expect(
    screen.getByTestId(`owner-slot-cell-${futureDate}T01:00:00.000Z`),
  ).toHaveAttribute('data-highlighted', 'true');

  const availableSlot = screen.getByTestId(`owner-slot-cell-${futureDate}T02:00:00.000Z`);
  await user.click(availableSlot);

  expect(await screen.findByText('Đặt sân cho khách vãng lai')).toBeInTheDocument();
  await user.type(screen.getByLabelText(/Tên khách hàng/i), 'Khách Gọi Điện');
  await user.type(screen.getByLabelText(/Số điện thoại liên hệ/i), '0912345678');
  await user.click(screen.getByRole('button', { name: 'Tạo đơn khách vãng lai' }));

  await expect
    .poll(() => walkInPayload)
    .toMatchObject({
      courtId: 'court-1',
      startAt: `${futureDate}T02:00:00.000Z`,
      endAt: `${futureDate}T03:00:00.000Z`,
      customerName: 'Khách Gọi Điện',
      contactPhone: '0912345678',
    });
});
