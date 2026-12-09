import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from 'antd';
import { http, HttpResponse } from 'msw';
import { beforeEach, expect, it, vi } from 'vitest';
import type { OwnerPaymentSettingsInput } from '@sango/shared';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/test-utils';
import OwnerPaymentSettings from './OwnerPaymentSettings';

const path = '/api/owner/stats/payment-settings';
const bankHubPath = '/api/owner/stats/bank-hub';
const saved = { accountNumber: '001234567', bankName: 'Vietcombank' };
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

beforeEach(() => {
  server.use(
    http.get(bankHubPath, () =>
      HttpResponse.json({
        data: { mode: null, linked: false, canUnlink: false },
      }),
    ),
  );
});

function renderSettings(route = '/') {
  return renderWithProviders(
    <App>
      <OwnerPaymentSettings />
    </App>,
    { route, preloadedState: { auth } },
  );
}

async function chooseBank(user: ReturnType<typeof userEvent.setup>, search: string, label: string) {
  await user.type(screen.getByRole('combobox', { name: /Tên ngân hàng/ }), search);
  await user.click(await screen.findByText(label));
}

it('saves only bank details and keeps leading zeros', async () => {
  const submissions: unknown[] = [];
  server.use(
    http.get(path, () => HttpResponse.json({ data: saved })),
    http.put(path, async ({ request }) => {
      const data = (await request.json()) as OwnerPaymentSettingsInput;
      submissions.push(data);
      return HttpResponse.json({ data });
    }),
  );
  const user = userEvent.setup();
  renderSettings();

  expect(await screen.findByLabelText(/Số tài khoản/)).toHaveValue('001234567');
  expect(screen.getByText(/SanGo tự tạo mã VietQR/)).toBeVisible();
  expect(screen.queryByLabelText('Ảnh mã QR')).not.toBeInTheDocument();
  await chooseBank(user, 'ky thuong', 'Techcombank — Kỹ thương Việt Nam');
  const save = screen.getByRole('button', { name: 'Lưu thông tin chuyển khoản' });
  await user.click(save);

  await screen.findByText('Đã lưu thông tin chuyển khoản');
  const section = save.closest('section');
  if (!section) throw new Error('Missing payment settings section');
  expect(within(section).queryByText('Đã lưu thông tin chuyển khoản')).not.toBeInTheDocument();
  expect(submissions).toEqual([{ accountNumber: '001234567', bankName: 'Techcombank' }]);
});

it('retains a bank name saved before the dropdown existed', async () => {
  const legacyBank = 'Ngân hàng đã nhập trước';
  const submissions: unknown[] = [];
  server.use(
    http.get(path, () => HttpResponse.json({ data: { ...saved, bankName: legacyBank } })),
    http.put(path, async ({ request }) => {
      submissions.push(await request.json());
      return HttpResponse.json({ data: { ...saved, bankName: legacyBank } });
    }),
  );
  const user = userEvent.setup();
  renderSettings();

  expect(await screen.findByText(legacyBank)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Lưu thông tin chuyển khoản' }));
  await screen.findByText('Đã lưu thông tin chuyển khoản');
  expect(submissions[0]).toMatchObject({ bankName: legacyBank });
});

it('checks the real server-side link after returning from SePay', async () => {
  let requests = 0;
  server.use(
    http.get(path, () => HttpResponse.json({ data: saved })),
    http.get(bankHubPath, () =>
      HttpResponse.json({
        data: { mode: 'sandbox', linked: false, canUnlink: false },
      }),
    ),
    http.post(bankHubPath + '/refresh', () => {
      requests++;
      return HttpResponse.json({ data: { mode: 'sandbox', linked: true, canUnlink: true } });
    }),
  );
  const { router } = renderSettings('/?bankhub=linked');
  expect(await screen.findByText('Đã liên kết tài khoản với SePay Bank Hub')).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Ngắt liên kết' })).toBeVisible();
  expect(requests).toBe(1);
  expect(router.state.location.search).toBe('');
});
