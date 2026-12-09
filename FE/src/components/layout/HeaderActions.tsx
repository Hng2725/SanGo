import { App, Avatar, Button, Dropdown, Space, Tooltip, type MenuProps } from 'antd';
import {
  CheckOutlined,
  DownOutlined,
  GlobalOutlined,
  MoonOutlined,
  SunOutlined,
} from '@ant-design/icons';
import { Link, useNavigate } from 'react-router';
import { useAppSelector } from '@/app/hooks';
import { useTheme } from '@/common/contexts/ThemeContext';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { getRoleLabel } from '@/common/i18n/labels';
import { useSignOut } from '@/features/auth/hooks/useSignOut';
import { selectCurrentUser } from '@/features/auth/model/authSlice';

export function HeaderActions({ dashboard = false }: { dashboard?: boolean }) {
  const { mode, toggle } = useTheme();
  const { language, setLanguage, t, tx } = useLanguage();
  const user = useAppSelector(selectCurrentUser);
  const navigate = useNavigate();
  const signOut = useSignOut();
  const { message } = App.useApp();
  const logout = () => {
    message.success(tx('Đã đăng xuất', 'Signed out'));
    signOut();
  };
  const rolePath =
    user?.role === 'ADMIN'
      ? '/admin'
      : user?.role === 'OWNER'
        ? user.ownerStatus === 'APPROVED'
          ? '/owner'
          : '/owner/pending'
        : '/me/bookings';
  const roleLabel =
    user?.role === 'ADMIN'
      ? tx('Trang quản trị', 'Admin portal')
      : user?.role === 'OWNER'
        ? t('owner')
        : t('bookingHistory');
  const userItems: MenuProps['items'] = user
    ? [
        {
          key: 'identity',
          disabled: true,
          label: (
            <span
              className={`user-dropdown-identity user-dropdown-identity-${user.role.toLowerCase()}`}
            >
              <strong>{user.fullName}</strong>
              <small>{user.email}</small>
            </span>
          ),
        },
        {
          key: 'area',
          label: (
            <Link to={rolePath} viewTransition>
              {roleLabel}
            </Link>
          ),
        },
        {
          key: 'profile',
          label: (
            <Link to="/me/profile" viewTransition>
              {t('profile')}
            </Link>
          ),
        },
        { type: 'divider' },
        {
          key: 'logout',
          label: t('logout'),
          onClick: logout,
          danger: true,
          className: 'logout-menu-item',
        },
      ]
    : [];
  const languageItems: MenuProps['items'] = [
    {
      key: 'vi',
      label: 'Tiếng Việt',
      icon: language === 'vi' ? <CheckOutlined /> : <span className="menu-check-placeholder" />,
    },
    {
      key: 'en',
      label: 'English',
      icon: language === 'en' ? <CheckOutlined /> : <span className="menu-check-placeholder" />,
    },
  ];

  return (
    <Space className={`header-actions ${dashboard ? 'header-actions-dashboard' : ''}`} size={8}>
      <Dropdown
        trigger={['click']}
        menu={{
          items: languageItems,
          onClick: ({ key }) => setLanguage(key === 'en' ? 'en' : 'vi'),
        }}
        placement="bottomRight"
      >
        <Button type="text" shape="circle" icon={<GlobalOutlined />} aria-label={t('language')} />
      </Dropdown>
      <Tooltip
        title={
          mode === 'light'
            ? tx('Chuyển sang giao diện tối', 'Switch to dark mode')
            : tx('Chuyển sang giao diện sáng', 'Switch to light mode')
        }
      >
        <Button
          type="text"
          shape="circle"
          icon={mode === 'dark' ? <SunOutlined /> : <MoonOutlined />}
          aria-label={t('theme')}
          onClick={toggle}
        />
      </Tooltip>
      {user ? (
        <Dropdown trigger={['click']} menu={{ items: userItems }} placement="bottomRight">
          <Button
            type="text"
            className="header-user-button"
            aria-label={tx(`Tài khoản ${user.fullName}`, `${user.fullName}'s account`)}
          >
            <Avatar size={34} className={`role-avatar role-avatar-${user.role.toLowerCase()}`}>
              {user.fullName.trim().slice(0, 1)}
            </Avatar>
            <span className="header-user-meta">
              <span>{user.fullName}</span>
              {dashboard && <small>{getRoleLabel(user.role, language)}</small>}
            </span>
            <DownOutlined className="header-user-chevron" />
          </Button>
        </Dropdown>
      ) : (
        <>
          <Link to="/login" viewTransition>
            {t('login')}
          </Link>
          <Button type="primary" onClick={() => navigate('/register', { viewTransition: true })}>
            {t('register')}
          </Button>
        </>
      )}
    </Space>
  );
}
