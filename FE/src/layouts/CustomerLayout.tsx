import type { ReactNode } from 'react';
import {
  CalendarOutlined,
  MessageOutlined,
  RedoOutlined,
  ScheduleOutlined,
  SearchOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { DashboardShell, type ShellMenuItem } from '@/components/layout/DashboardShell';
import { HeaderActions } from '@/components/layout/HeaderActions';
import { withAuthGuard } from '@/common/hoc/withAuthGuard';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useAppSelector } from '@/app/hooks';
import { selectCurrentUser } from '@/features/auth/model/authSlice';
import { ComplaintNotifications } from '@/features/complaints';

function CustomerLayoutBase({ children }: { children?: ReactNode }) {
  const { t } = useLanguage();
  const user = useAppSelector(selectCurrentUser);
  const accountNavItems: ShellMenuItem[] =
    user?.role === 'CUSTOMER'
      ? [
          { key: 'bookings', href: '/me/bookings', label: t('bookingHistory'), icon: <ScheduleOutlined /> },
          { key: 'recurring', href: '/me/recurring', label: t('recurring'), icon: <RedoOutlined /> },
          { key: 'complaints', href: '/me/complaints', label: t('complaints'), icon: <MessageOutlined /> },
          { key: 'profile', href: '/me/profile', label: t('profile'), icon: <UserOutlined /> },
        ]
      : [
          { key: 'profile', href: '/me/profile', label: t('profile'), icon: <UserOutlined /> },
          {
            key: 'management',
            href:
              user?.role === 'ADMIN'
                ? '/admin'
                : user?.ownerStatus === 'APPROVED'
                  ? '/owner'
                  : '/owner/pending',
            label: t('backManagement'),
            icon: <CalendarOutlined />,
          },
        ];

  return (
    <DashboardShell
      title={t('account')}
      rootLabel={t('account')}
      items={[
        ...accountNavItems,
        { key: 'search', href: '/venues', label: t('search'), icon: <SearchOutlined /> },
      ]}
      actions={<>{user?.role === 'CUSTOMER' && <ComplaintNotifications role="customer" />}<HeaderActions dashboard /></>}
    >
      {children}
    </DashboardShell>
  );
}
export default withAuthGuard(CustomerLayoutBase, { allowUnapprovedOwner: true });
