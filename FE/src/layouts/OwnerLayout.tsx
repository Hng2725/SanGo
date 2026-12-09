import type { ReactNode } from 'react';
import {
  BarChartOutlined,
  CalendarOutlined,
  EnvironmentOutlined,
  ExclamationCircleOutlined,
  LineChartOutlined,
  ScheduleOutlined,
  StarOutlined,
} from '@ant-design/icons';
import { DashboardShell, type ShellMenuItem } from '@/components/layout/DashboardShell';
import { HeaderActions } from '@/components/layout/HeaderActions';
import { withAuthGuard } from '@/common/hoc/withAuthGuard';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useGetOwnerBookingsQuery } from '@/features/owner-bookings/api/ownerBookingsApi';
import { ComplaintNotifications } from '@/features/complaints';

function OwnerLayoutBase({ children }: { children?: ReactNode }) {
  const { t, tx } = useLanguage();
  const pending = useGetOwnerBookingsQuery(
    { page: 1, pageSize: 1, status: 'PENDING' },
    { pollingInterval: 60_000, skipPollingIfUnfocused: true },
  );
  const items: ShellMenuItem[] = [
    { key: 'overview', label: t('dashboard'), href: '/owner', icon: <LineChartOutlined /> },
    { key: 'venues', label: t('venues'), href: '/owner/venues', icon: <EnvironmentOutlined /> },
    { key: 'schedule', label: t('schedule'), href: '/owner/schedule', icon: <CalendarOutlined /> },
    { key: 'bookings', label: t('bookings'), href: '/owner/bookings', icon: <ScheduleOutlined />, badge: { count: pending.data?.total ?? 0, tone: 'warning' } },
    { key: 'revenue', label: t('revenue'), href: '/owner/revenue', icon: <BarChartOutlined /> },
    { key: 'reviews', label: t('reviews'), href: '/owner/reviews', icon: <StarOutlined /> },
    { key: 'complaints', label: t('complaints'), href: '/owner/complaints', icon: <ExclamationCircleOutlined /> },
  ];
  return (
    <DashboardShell
      title={t('owner')}
      rootLabel={tx('Chủ sân', 'Owner')}
      items={items}
      actions={<><ComplaintNotifications role="owner" /><HeaderActions dashboard /></>}
    >
      {children}
    </DashboardShell>
  );
}
export default withAuthGuard(OwnerLayoutBase, { roles: ['OWNER'] });
