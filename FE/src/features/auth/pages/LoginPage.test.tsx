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
    render(<Provider store={makeStore()}><MemoryRouter initialEntries={['/login']}><Routes><Route path="/login" element={<LoginPage />} /></Routes></MemoryRouter></Provider>);
    await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findAllByText(/Required|Invalid|không hợp lệ|String must contain/i)).not.toHaveLength(0);
  });
  it('opens the public homepage for a normal admin login', async () => {
    server.use(http.post('/api/auth/login', () => HttpResponse.json({ data: { user: { id: 'a1', email: 'admin@sango.vn', fullName: 'Admin', phone: null, role: 'ADMIN', status: 'ACTIVE', ownerStatus: 'NONE', createdAt: '2026-11-20T00:00:00Z' }, accessToken: 'demo' } })));
    render(<Provider store={makeStore()}><MemoryRouter initialEntries={['/login']}><Routes><Route path="/login" element={<LoginPage />} /><Route path="/" element={<h1>Tìm sân trống, đặt giờ chơi.</h1>} /><Route path="/admin" element={<div>Admin dashboard</div>} /></Routes></MemoryRouter></Provider>);
    await userEvent.type(screen.getByRole('textbox', { name: 'Email' }), 'admin@sango.vn');
    await userEvent.type(screen.getByLabelText('Mật khẩu'), 'Admin@123');
    await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByRole('heading', { name: 'Tìm sân trống, đặt giờ chơi.' })).toBeInTheDocument();
  });

  it.each([
    ['OWNER', false, '/'],
    ['CUSTOMER', true, '/'],
    ['CUSTOMER', false, '/me/bookings'],
  ] as const)('handles an old customer destination for %s after manual logout %s', async (role, manual, destination) => {
    const store = makeStore();
    if (manual) store.dispatch(loggedOut('manual'));
    server.use(http.post('/api/auth/login', () => HttpResponse.json({
      data: { user: { id: 'new-user', email: 'new@example.test', fullName: 'Tài khoản mới', phone: null, role, status: 'ACTIVE', ownerStatus: role === 'OWNER' ? 'APPROVED' : 'NONE', createdAt: '2026-11-20T00:00:00Z' }, accessToken: 'new-token' },
    })));
    render(<Provider store={store}><MemoryRouter initialEntries={['/login?redirect=%2Fme%2Fbookings']}><Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<h1>Trang chủ</h1>} />
      <Route path="/me/bookings" element={<h1>Lịch đặt sân</h1>} />
    </Routes></MemoryRouter></Provider>);
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox', { name: 'Email' }), 'new@example.test');
    await user.type(screen.getByLabelText('Mật khẩu'), 'Testing@123');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByRole('heading', { name: destination === '/' ? 'Trang chủ' : 'Lịch đặt sân' })).toBeInTheDocument();
  });
});
