import { App } from 'antd';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { UserDto } from '@sango/shared';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/test-utils';
import ProfilePage from './ProfilePage';

const customer: UserDto = {
  id: 'u1',
  email: 'player@sango.vn',
  fullName: 'Nguyễn Minh',
  phone: '0901234567',
  role: 'CUSTOMER',
  status: 'ACTIVE',
  ownerStatus: 'NONE',
  createdAt: '2026-11-20T00:00:00Z',
};

function renderProfile() {
  return renderWithProviders(
    <App>
      <ProfilePage />
    </App>,
    {
      path: '/me/profile',
      route: '/me/profile',
      preloadedState: {
        auth: { user: customer, accessToken: 'token', status: 'authenticated' },
      },
    },
  );
}

describe('ProfilePage change password errors', () => {
  it('maps VALIDATION_ERROR details to newPassword without misattributing to currentPassword', async () => {
    server.use(
      http.patch('/api/users/me/password', () =>
        HttpResponse.json(
          {
            statusCode: 400,
            error: 'Bad Request',
            code: 'VALIDATION_ERROR',
            message: 'Dữ liệu không hợp lệ',
            details: [{ path: 'newPassword', message: 'Mật khẩu mới không được trùng mật khẩu cũ' }],
            path: '/api/users/me/password',
            timestamp: '2026-12-01T00:00:00Z',
          },
          { status: 400 },
        ),
      ),
    );
    renderProfile();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Mật khẩu hiện tại'), 'OldPass@123');
    await user.type(screen.getByLabelText('Mật khẩu mới'), 'OldPass@123');
    await user.type(screen.getByLabelText('Nhập lại mật khẩu'), 'OldPass@123');
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));

    expect(
      await screen.findByText('Mật khẩu mới không được trùng mật khẩu cũ'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Mật khẩu hiện tại chưa đúng.')).not.toBeInTheDocument();
  });

  it('shows Alert instead of currentPassword field error when VALIDATION_ERROR has no matching detail', async () => {
    server.use(
      http.patch('/api/users/me/password', () =>
        HttpResponse.json(
          {
            statusCode: 400,
            error: 'Bad Request',
            code: 'VALIDATION_ERROR',
            message: 'Yêu cầu đổi mật khẩu không hợp lệ',
            path: '/api/users/me/password',
            timestamp: '2026-12-01T00:00:00Z',
          },
          { status: 400 },
        ),
      ),
    );
    renderProfile();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Mật khẩu hiện tại'), 'OldPass@123');
    await user.type(screen.getByLabelText('Mật khẩu mới'), 'NewPass@123');
    await user.type(screen.getByLabelText('Nhập lại mật khẩu'), 'NewPass@123');
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));

    expect(await screen.findByText('Yêu cầu đổi mật khẩu không hợp lệ')).toBeInTheDocument();
    expect(screen.queryByText('Mật khẩu hiện tại chưa đúng.')).not.toBeInTheDocument();
  });
});