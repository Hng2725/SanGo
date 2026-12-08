import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from 'antd';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/test-utils';
import OwnerPaymentSettings from './OwnerPaymentSettings';

const path = '/api/owner/stats/payment-settings';
const qrImageDataUrl = 'data:image/png;base64,AQID';
const saved = { accountNumber: '001234567', bankName: 'Vietcombank', qrImageDataUrl };
const auth = {
  user: {
    id: 'owner-a',
    fullName: 'Chủ sân',
    email: 'owner@example.test',
    phone: null,
    role: 'OWNER',
    status: 'ACTIVE',
    ownerStatus: 'APPROVED',
    createdAt: '2026-12-08T00:00:00Z',
  },
  accessToken: 'test-token',
  status: 'authenticated',
} as const;

it('gọi trở về sau khi lưu thành công', async () => {
  const onSaved = vi.fn();
  server.use(
    http.get(path, () => HttpResponse.json({ data: saved })),
    http.put(path, () => HttpResponse.json({ data: saved })),
  );
  const user = userEvent.setup();
  renderWithProviders(<App><OwnerPaymentSettings onSaved={onSaved} /></App>, { preloadedState: { auth } });
  await screen.findByLabelText(/Số tài khoản/);
  await user.click(screen.getByRole('button', { name: 'Lưu thông tin chuyển khoản' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
}, 20000);

it('không trở về khi lưu thất bại', async () => {
  const onSaved = vi.fn();
  server.use(
    http.get(path, () => HttpResponse.json({ data: saved })),
    http.put(path, () => HttpResponse.json({ message: 'Lưu thất bại' }, { status: 500 })),
  );
  const user = userEvent.setup();
  renderWithProviders(<App><OwnerPaymentSettings onSaved={onSaved} /></App>, { preloadedState: { auth } });
  await screen.findByLabelText(/Số tài khoản/);
  await user.click(screen.getByRole('button', { name: 'Lưu thông tin chuyển khoản' }));
  expect(await screen.findByText('Không kết nối được máy chủ')).toBeVisible();
  expect(onSaved).not.toHaveBeenCalled();
}, 20000);

function renderSettings() {
  return renderWithProviders(
    <App>
      <OwnerPaymentSettings />
    </App>,
    { preloadedState: { auth } },
  );
}

async function chooseBank(user: ReturnType<typeof userEvent.setup>, search: string, label: string) {
  await user.type(screen.getByRole('combobox', { name: /Tên ngân hàng/ }), search);
  await user.click(await screen.findByText(label));
}

it('keeps leading zeros and the saved QR when selecting a bank by its Vietnamese name', async () => {
  const submissions: FormData[] = [];
  server.use(
    http.get(path, () => HttpResponse.json({ data: saved })),
    http.put(path, async ({ request }) => {
      const data = await request.formData();
      submissions.push(data);
      return HttpResponse.json({ data: { ...saved, bankName: data.get('bankName') } });
    }),
  );
  const user = userEvent.setup();
  renderSettings();

  expect(await screen.findByLabelText(/Số tài khoản/)).toHaveValue('001234567');
  expect(screen.getByRole('img', { name: 'Mã QR chuyển khoản' })).toHaveAttribute(
    'src',
    qrImageDataUrl,
  );
  await chooseBank(user, 'ky thuong', 'Techcombank — Kỹ thương Việt Nam');
  const save = screen.getByRole('button', { name: 'Lưu thông tin chuyển khoản' });
  await user.click(save);

  await screen.findByText('Đã lưu thông tin chuyển khoản');
  const section = save.closest('section');
  if (!section) throw new Error('Missing payment settings section');
  expect(within(section).queryByText('Đã lưu thông tin chuyển khoản')).not.toBeInTheDocument();
  expect(submissions).toHaveLength(1);
  expect(submissions[0].get('accountNumber')).toBe('001234567');
  expect(submissions[0].get('bankName')).toBe('Techcombank');
  expect(submissions[0].get('qrImage')).toBeNull();
  expect(submissions[0].get('qrAction')).toBeNull();
  expect(screen.getByRole('img', { name: 'Mã QR chuyển khoản' })).toBeInTheDocument();
});

it('sends the selected QR file with the payment settings', async () => {
  const submissions: FormData[] = [];
  server.use(
    http.get(path, () => HttpResponse.json({ data: null })),
    http.put(path, async ({ request }) => {
      submissions.push(await request.formData());
      return HttpResponse.json({ data: saved });
    }),
  );
  const user = userEvent.setup();
  renderSettings();

  await user.type(await screen.findByLabelText(/Số tài khoản/), '001234567');
  await chooseBank(user, 'VCB', 'Vietcombank — Ngoại thương Việt Nam');
  await user.upload(
    screen.getByLabelText('Ảnh mã QR'),
    new File(['png'], 'qr.png', { type: 'image/png' }),
  );
  await screen.findByRole('img', { name: 'Mã QR chuyển khoản' });
  await user.click(screen.getByRole('button', { name: 'Lưu thông tin chuyển khoản' }));

  await waitFor(() => expect(submissions).toHaveLength(1));
  const qrImage = submissions[0].get('qrImage');
  expect(qrImage).toMatchObject({ size: 3, type: 'image/png' });
  await expect((qrImage as Blob).text()).resolves.toBe('png');
  await screen.findByText('Đã lưu thông tin chuyển khoản');
});

it('retains a bank name saved before the dropdown existed', async () => {
  const legacyBank = 'Ngân hàng đã nhập trước';
  const submissions: FormData[] = [];
  server.use(
    http.get(path, () => HttpResponse.json({ data: { ...saved, bankName: legacyBank } })),
    http.put(path, async ({ request }) => {
      submissions.push(await request.formData());
      return HttpResponse.json({ data: { ...saved, bankName: legacyBank } });
    }),
  );
  const user = userEvent.setup();
  renderSettings();

  expect(await screen.findByText(legacyBank)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Lưu thông tin chuyển khoản' }));
  await screen.findByText('Đã lưu thông tin chuyển khoản');
  expect(submissions[0].get('bankName')).toBe(legacyBank);
});
