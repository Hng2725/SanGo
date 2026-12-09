import { App } from 'antd';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { makeStore } from '@/app/store';
import { server } from '@/test/msw/server';
import { loggedOut } from '../model/authSlice';
import LoginPage from './LoginPage';

describe('LoginPage', () => {
  it('shows validation errors for empty fields', async () => {
    render(
      <Provider store={makeStore()}>
        <App>
          <MemoryRouter initialEntries={['/login']}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
            </Routes>
          </MemoryRouter>
        </App>
      </Provider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findAllByText(/Required|Invalid|không hợp lệ|String must contain/i)).not.toHaveLength(0);
  });

  it('opens the public homepage for a normal admin login', async () => {
    server.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json({
          data: {
            user: {
              id: 'a1',
              email: 'admin@sango.vn',
              fullName: 'Admin',
              phone: null,
              role: 'ADMIN',
              status: 'ACTIVE',
              ownerStatus: 'NONE',
              createdAt: '2026-11-20T00:00:00Z',
            },
            accessToken: 'demo',
          },
        }),
      ),
    );
    render(
      <Provider store={makeStore()}>
        <App>
          <MemoryRouter initialEntries={['/login']}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/" element={<h1>Tìm sân trống, đặt giờ chơi.</h1>} />
              <Route path="/admin" element={<div>Admin dashboard</div>} />
            </Routes>
          </MemoryRouter>
        </App>
      </Provider>,
    );
    await userEvent.type(screen.getByRole('textbox', { name: 'Email' }), 'admin@sango.vn');
    await userEvent.type(screen.getByLabelText('Mật khẩu'), 'Admin@123');
    await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByRole('heading', { name: 'Tìm sân trống, đặt giờ chơi.' })).toBeInTheDocument();
  });

  it.each([
    ['OWNER', false, '/'],
    ['CUSTOMER', true, '/me/bookings'],
    ['CUSTOMER', false, '/me/bookings'],
  ] as const)(
    'respects explicit redirect for %s when signedOutManually=%s',
    async (role, manual, destination) => {
      const store = makeStore();
      if (manual) store.dispatch(loggedOut('manual'));
      server.use(
        http.post('/api/auth/login', () =>
          HttpResponse.json({
            data: {
              user: {
                id: 'new-user',
                email: 'new@example.test',
                fullName: 'Tài khoản mới',
                phone: null,
                role,
                status: 'ACTIVE',
                ownerStatus: role === 'OWNER' ? 'APPROVED' : 'NONE',
                createdAt: '2026-11-20T00:00:00Z',
              },
              accessToken: 'new-token',
            },
          }),
        ),
      );
      render(
        <Provider store={store}>
          <App>
            <MemoryRouter initialEntries={['/login?redirect=%2Fme%2Fbookings']}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/" element={<h1>Trang chủ</h1>} />
                <Route path="/me/bookings" element={<h1>Lịch đặt sân</h1>} />
              </Routes>
            </MemoryRouter>
          </App>
        </Provider>,
      );
      const user = userEvent.setup();
      await user.type(screen.getByRole('textbox', { name: 'Email' }), 'new@example.test');
      await user.type(screen.getByLabelText('Mật khẩu'), 'Testing@123');
      await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
      expect(
        await screen.findByRole('heading', { name: destination === '/' ? 'Trang chủ' : 'Lịch đặt sân' }),
      ).toBeInTheDocument();
    },
  );

  it('completes forgot-password and reset-password flow via modal', async () => {
    let resetPayload: Record<string, unknown> | null = null;
    server.use(
      http.post('/api/auth/forgot-password', () =>
        HttpResponse.json({ data: { message: 'sent' } }),
      ),
      http.post('/api/auth/reset-password', async ({ request }) => {
        resetPayload = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ data: { message: 'reset' } });
      }),
    );
    render(
      <Provider store={makeStore()}>
        <App>
          <MemoryRouter initialEntries={['/login']}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
            </Routes>
          </MemoryRouter>
        </App>
      </Provider>,
    );
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox', { name: 'Email' }), 'player@sango.vn');
    await user.click(screen.getByRole('button', { name: 'Quên mật khẩu?' }));
    await user.click(await screen.findByRole('button', { name: 'Gửi yêu cầu' }));

    const tokenInput = await screen.findByLabelText('Mã đặt lại mật khẩu');
    await user.type(tokenInput, 'reset-token-1234567890');
    await user.type(screen.getByLabelText('Mật khẩu mới'), 'NewPass@123');
    await user.click(screen.getByRole('button', { name: 'Đặt lại mật khẩu' }));

    expect(
      await screen.findByText('Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.'),
    ).toBeInTheDocument();
    expect(resetPayload).toEqual({
      email: 'player@sango.vn',
      token: 'reset-token-1234567890',
      newPassword: 'NewPass@123',
    });
  });
});
