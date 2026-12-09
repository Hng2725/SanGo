import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/test-utils';
import AdminComplaintsPage from '../pages/AdminComplaintsPage';

it('không cho xử lý khiếu nại đã giải quyết hoặc từ chối', async () => {
  const base = { type: 'COURT_QUALITY', bookingCode: 'SG01', venue: { id: 'v1', name: 'Sân A' }, author: { fullName: 'Khách An' }, createdAt: '2026-12-01T10:00:00Z', firstRespondedAt: null, firstResponseDueAt: '2026-12-02T10:00:00Z', dueAt: '2026-12-04T10:00:00Z' };
  server.use(
    http.get('/api/admin/complaints/venues', () => HttpResponse.json({ data: [] })),
    http.get('/api/admin/complaints', () => HttpResponse.json({ data: { items: [
      { ...base, id: 'open', code: 'KN-0001', status: 'OPEN' },
      { ...base, id: 'done', code: 'KN-0002', status: 'RESOLVED' },
      { ...base, id: 'rejected', code: 'KN-0003', status: 'REJECTED' },
    ], total: 3, page: 1, pageSize: 10, totalPages: 1 } })),
  );
  renderWithProviders(<AdminComplaintsPage />, { path: '/admin/complaints', route: '/admin/complaints' });
  const open = await screen.findByRole('row', { name: /KN-0001/ });
  expect(within(open).getByRole('button', { name: 'Xử lý' })).toBeEnabled();
  expect(within(screen.getByRole('row', { name: /KN-0002/ })).getByRole('button', { name: 'Xử lý' })).toBeDisabled();
  expect(within(screen.getByRole('row', { name: /KN-0003/ })).getByRole('button', { name: 'Xử lý' })).toBeDisabled();
}, 20000);
