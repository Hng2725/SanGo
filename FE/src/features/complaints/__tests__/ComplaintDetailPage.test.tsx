import { App } from 'antd';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import { renderWithProviders } from '@/test/test-utils';
import { server } from '@/test/msw/server';
import ComplaintDetailPage from '../pages/ComplaintDetailPage';

it('hiển thị nội dung gốc và yêu cầu người phụ trách trước khi xử lý', async () => {
  server.use(
    http.get('/api/admin/complaints/c1', () =>
      HttpResponse.json({
        data: {
          id: 'c1',
          code: 'KN-0001',
          type: 'COURT_QUALITY',
          title: 'Mặt sân ướt',
          content: 'Sân bị đọng nước và không thể sử dụng an toàn.',
          status: 'OPEN',
          createdAt: '2026-12-09T01:00:00Z',
          updatedAt: '2026-12-09T01:00:00Z',
          firstRespondedAt: null,
          firstResponseDueAt: '2026-12-10T01:00:00Z',
          dueAt: '2026-12-12T01:00:00Z',
          author: { fullName: 'Khách An' },
          desiredResolution: 'NOTE_ONLY',
          requestedAmount: null,
          contactPhone: null,
          booking: null,
          attachments: [],
          events: [],
          assigneeOptions: [{ id: 'owner-1', fullName: 'Chủ sân', roleLabel: 'Chủ sân' }],
          assigneeId: null,
          adminResponse: null,
          draftResponse: null,
          draftRejectReason: null,
          internalNote: null,
          resolutionType: null,
          refundAmount: null,
          rejectReason: null,
        },
      }),
    ),
  );
  const user = userEvent.setup();
  renderWithProviders(
    <App>
      <ComplaintDetailPage />
    </App>,
    { path: '/admin/complaints/:id', route: '/admin/complaints/c1' },
  );
  expect(await screen.findByText('Sân bị đọng nước và không thể sử dụng an toàn.')).toBeVisible();
  await user.click(screen.getByRole('combobox', { name: 'Chuyển trạng thái' }));
  const options = await screen.findAllByText('Đang xử lý');
  await user.click(options[options.length - 1]);
  await user.click(screen.getByRole('button', { name: 'Xác nhận & gửi khách' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Vui lòng chọn người phụ trách khi chuyển sang Đang xử lý',
  );
}, 20000);

it.each(['RESOLVED', 'REJECTED'] as const)(
  'chỉ cho xem chi tiết khi khiếu nại ở trạng thái %s',
  async (status) => {
    server.use(http.get('/api/admin/complaints/c1', () => HttpResponse.json({ data: {
      id: 'c1', code: 'KN-0001', type: 'COURT_QUALITY', title: 'Mặt sân ướt', content: 'Sân không đạt chất lượng.', status,
      createdAt: '2026-12-09T01:00:00Z', updatedAt: '2026-12-09T01:00:00Z', firstRespondedAt: '2026-12-09T02:00:00Z', firstResponseDueAt: '2026-12-10T01:00:00Z', dueAt: '2026-12-12T01:00:00Z', author: { fullName: 'Khách An' }, desiredResolution: 'NOTE_ONLY', requestedAmount: null, contactPhone: null, booking: null, attachments: [], events: [], assigneeOptions: [], assigneeId: null, adminResponse: null, draftResponse: null, draftRejectReason: null, resolutionType: null, refundAmount: null, rejectReason: null,
    } })));
    renderWithProviders(<App><ComplaintDetailPage /></App>, { path: '/admin/complaints/:id', route: '/admin/complaints/c1' });
    expect(await screen.findByText('Khiếu nại đã được đóng')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Lưu nháp' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xác nhận & gửi khách' })).not.toBeInTheDocument();
  }, 20000,
);
