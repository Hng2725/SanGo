import { expect, it } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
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
    { name: /Khung 08:00 - Khách An - 08:00 – 10:00/ },
    { timeout: 5000 },
  );
  expect(screen.getAllByRole('button', { name: /Khách An/ })).toHaveLength(1);
  const [, month, day] = weekStart.split('-');
  const dayHeading = screen.getByRole('heading', { name: /1 giờ trống/ });
  expect(within(dayHeading).getByText(`${Number(day)}/${month}`)).toHaveAttribute('datetime', weekStart);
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
