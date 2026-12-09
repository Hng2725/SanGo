import { App } from 'antd';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/test-utils';
import { ComplaintForm } from '../components/ComplaintForm';

it('kiểm tra mô tả và gửi loại khiếu nại cùng đơn liên quan', async () => {
  let sent: unknown;
  server.use(
    http.post('/api/complaints', async ({ request }) => {
      sent = await request.json();
      return HttpResponse.json({ data: { id: 'complaint-1' } }, { status: 201 });
    }),
  );
  const onSuccess = vi.fn();
  const user = userEvent.setup();
  renderWithProviders(
    <App>
      <ComplaintForm
        venueId="venue-1"
        bookingId="booking-1"
        totalPrice={200000}
        onSuccess={onSuccess}
      />
    </App>,
  );
  await user.click(screen.getByRole('button', { name: 'Gửi khiếu nại' }));
  expect(await screen.findByText('Vui lòng chọn loại khiếu nại')).toBeInTheDocument();
  await user.click(screen.getByRole('combobox', { name: /Loại khiếu nại/ }));
  await user.click(await screen.findByText('Chất lượng sân'));
  await user.type(
    screen.getByRole('textbox', { name: /Mô tả chi tiết/ }),
    'Sân bị đọng nước và không thể sử dụng an toàn.',
  );
  await user.click(screen.getByRole('button', { name: 'Gửi khiếu nại' }));
  await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
  expect(sent).toMatchObject({
    venueId: 'venue-1',
    bookingId: 'booking-1',
    type: 'COURT_QUALITY',
    desiredResolution: 'NOTE_ONLY',
    attachments: [],
  });
}, 20000);
