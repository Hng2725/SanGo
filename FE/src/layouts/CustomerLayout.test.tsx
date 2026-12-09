import { App } from 'antd';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { UserDto } from '@sango/shared';
import { expect, it } from 'vitest';
import { renderWithProviders } from '@/test/test-utils';
import CustomerLayout from './CustomerLayout';

it('uses the dashboard drawer to navigate between customer account pages', async () => {
  const customer: UserDto = {
    id: 'customer',
    email: 'customer@example.test',
    fullName: 'Khách hàng An',
    phone: null,
    role: 'CUSTOMER',
    status: 'ACTIVE',
    ownerStatus: 'NONE',
    createdAt: '2026-12-04T00:00:00Z',
  };
  const { router } = renderWithProviders(
    <App>
      <CustomerLayout>Chi tiết đơn đặt sân</CustomerLayout>
    </App>,
    {
      path: '*',
      route: '/me/bookings/b1',
      preloadedState: {
        auth: { user: customer, accessToken: 'test-token', status: 'authenticated' },
      },
    },
  );
  const user = userEvent.setup();

  expect(within(screen.getByRole('navigation')).getByText('Lịch đặt sân')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Mở menu' }));
  const drawer = await screen.findByRole('dialog');
  expect(within(drawer).getByRole('menuitem', { name: /Tìm sân/ })).toBeVisible();
  await user.click(within(drawer).getByRole('menuitem', { name: /Lịch cố định/ }));

  await waitFor(() => expect(router.state.location.pathname).toBe('/me/recurring'));
  expect(within(screen.getByRole('navigation')).getByText('Lịch cố định')).toBeVisible();
});

it('allows a pending owner to access /me/profile and routes back-to-management to /owner/pending', async () => {
  const pendingOwner: UserDto = {
    id: 'owner-pending',
    email: 'owner@example.test',
    fullName: 'Chủ sân chờ duyệt',
    phone: null,
    role: 'OWNER',
    status: 'ACTIVE',
    ownerStatus: 'PENDING',
    createdAt: '2026-12-04T00:00:00Z',
  };
  const { router } = renderWithProviders(
    <App>
      <CustomerLayout>Hồ sơ cá nhân</CustomerLayout>
    </App>,
    {
      path: '*',
      route: '/me/profile',
      preloadedState: {
        auth: { user: pendingOwner, accessToken: 'test-token', status: 'authenticated' },
      },
    },
  );
  expect(screen.getByText('Hồ sơ cá nhân')).toBeVisible();
  await userEvent.setup().click(screen.getByRole('button', { name: 'Mở menu' }));
  const drawer = await screen.findByRole('dialog');
  await userEvent.setup().click(within(drawer).getByRole('menuitem', { name: /Về trang quản lý/ }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/owner/pending'));
});
