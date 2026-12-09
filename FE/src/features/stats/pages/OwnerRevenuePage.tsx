import { Alert, Button, Skeleton } from 'antd';
import { addDaysToDateStr, toVnParts, type RevenuePoint } from '@sango/shared';
import { lazy, Suspense, useState } from 'react';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { formatCurrency, formatDate } from '@/common/utils/format';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import { useGetRevenueQuery } from '../api/statsApi';
import OwnerPaymentSettings from '../components/OwnerPaymentSettings';
import styles from './OwnerRevenuePage.module.css';

const RevenueChart = lazy(() => import('../components/RevenueChart'));
const formatPercentVi = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 });
const formatPercentEn = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });

function monthToDate(today: string) {
  const from = `${today.slice(0, 7)}-01`;
  const lastMonthEnd = addDaysToDateStr(from, -1);
  const comparisonFrom = `${lastMonthEnd.slice(0, 7)}-01`;
  const sameDayLastMonth = addDaysToDateStr(comparisonFrom, Number(today.slice(-2)) - 1);
  return {
    from,
    comparisonFrom,
    comparisonTo: sameDayLastMonth < lastMonthEnd ? sameDayLastMonth : lastMonthEnd,
  };
}

function MonthComparison({ revenue, previousRevenue }: { revenue: number; previousRevenue: number }) {
  const { language, tx } = useLanguage();
  if (previousRevenue === 0) {
    return (
      <p className={styles.comparison}>
        {tx(
          'Cùng kỳ tháng trước chưa có doanh thu để so sánh',
          'No revenue in the same period last month for comparison',
        )}
      </p>
    );
  }

  const change = (revenue - previousRevenue) / previousRevenue;
  const magnitude = Math.abs(change);
  const percentage = magnitude > 0 && magnitude < 0.001
    ? tx('dưới 0,1%', 'under 0.1%')
    : (language === 'en' ? formatPercentEn : formatPercentVi).format(magnitude);
  const text =
    change === 0
      ? tx(
          'Không đổi (0%) so với cùng kỳ tháng trước',
          'Unchanged (0%) compared to the same period last month',
        )
      : change > 0
        ? tx(
            `Tăng ${percentage} so với cùng kỳ tháng trước`,
            `Up ${percentage} compared to the same period last month`,
          )
        : tx(
            `Giảm ${percentage} so với cùng kỳ tháng trước`,
            `Down ${percentage} compared to the same period last month`,
          );

  return (
    <p className={styles.comparison} data-change={change > 0 ? 'up' : change < 0 ? 'down' : undefined}>
      {text}
    </p>
  );
}

function DailyRevenueTable({ points }: { points: RevenuePoint[] }) {
  const { tx } = useLanguage();
  return (
    <table className={styles.dailyRevenue} aria-label={tx('Doanh thu từng ngày', 'Daily revenue')}>
      <thead>
        <tr>
          <th scope="col">{tx('Ngày chơi', 'Play date')}</th>
          <th scope="col">{tx('Doanh thu', 'Revenue')}</th>
        </tr>
      </thead>
      <tbody>
        {points.map((point) => (
          <tr key={point.period}>
            <th scope="row"><time dateTime={point.period}>{formatDate(point.period)}</time></th>
            <td>{formatCurrency(point.revenue)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function OwnerRevenuePage() {
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Doanh thu', 'Revenue'));
  const [view, setView] = useState<'week' | 'month'>('week');
  const to = toVnParts(new Date()).dateStr;
  const month = view === 'month' ? monthToDate(to) : null;
  const from = month?.from ?? addDaysToDateStr(to, -6);
  const { currentData, isLoading, isError, error, refetch } = useGetRevenueQuery({
    from: month?.comparisonFrom ?? from,
    to,
    groupBy: 'day',
  });
  const points = currentData?.points.filter(({ period }) => period >= from) ?? [];
  const totalRevenue = points.reduce((sum, point) => sum + point.revenue, 0);
  const totalBookings = points.reduce((sum, point) => sum + point.bookingCount, 0);
  const previousRevenue = month
    ? currentData?.points
        .filter(({ period }) => period <= month.comparisonTo)
        .reduce((sum, point) => sum + point.revenue, 0) ?? 0
    : 0;

  return (
    <>
      <PageHeader title={tx('Doanh thu', 'Revenue')} />
      <div className={styles.pageGrid}>
        <Section
          title={
            month
              ? tx('Doanh thu tháng này', 'Revenue this month')
              : tx('Doanh thu 7 ngày qua', 'Revenue over the last 7 days')
          }
          className={styles.report}
          extra={
            <div className={styles.rangeButtons} role="group" aria-label={tx('Khoảng thời gian', 'Time range')}>
              <Button
                size="small"
                type={view === 'week' ? 'primary' : 'default'}
                aria-pressed={view === 'week'}
                onClick={() => setView('week')}
              >
                {tx('7 ngày', '7 days')}
              </Button>
              <Button
                size="small"
                type={view === 'month' ? 'primary' : 'default'}
                aria-pressed={view === 'month'}
                onClick={() => setView('month')}
              >
                {tx('Tháng này', 'This month')}
              </Button>
            </div>
          }
        >
          <p className={styles.period}>
            {formatDate(from)} – {formatDate(to)}
          </p>
          {isError ? (
            <Alert
              type="error"
              showIcon
              title={getErrorMessage(error, language)}
              action={<Button onClick={() => void refetch()}>{tx('Thử lại', 'Retry')}</Button>}
            />
          ) : isLoading || !currentData ? (
            <Skeleton active paragraph={{ rows: 6 }} />
          ) : (
            <>
              <dl className={styles.totals}>
                <div>
                  <dt>{tx('Tổng doanh thu', 'Total revenue')}</dt>
                  <dd>{formatCurrency(totalRevenue)}</dd>
                </div>
                <div>
                  <dt>{tx('Đơn đã hoàn thành', 'Completed bookings')}</dt>
                  <dd>{totalBookings.toLocaleString(language === 'en' ? 'en-US' : 'vi-VN')}</dd>
                </div>
              </dl>
              {month && (
                <div className={styles.monthComparison}>
                  <MonthComparison revenue={totalRevenue} previousRevenue={previousRevenue} />
                  <p className={styles.comparisonPeriod}>
                    {formatDate(month.comparisonFrom)} – {formatDate(month.comparisonTo)}
                    {' · '}{formatCurrency(previousRevenue)}
                  </p>
                </div>
              )}
              <p className={styles.caption}>
                {tx(
                  'Tính theo ngày chơi của các đơn đã hoàn thành.',
                  'Calculated by play date of completed bookings.',
                )}
              </p>
              <Suspense fallback={<Skeleton active paragraph={{ rows: 4 }} />}>
                <RevenueChart points={points} />
              </Suspense>
              {month ? (
                <details className={styles.dailyDetails}>
                  <summary>{tx('Xem doanh thu từng ngày', 'View daily revenue')}</summary>
                  <DailyRevenueTable points={points} />
                </details>
              ) : <DailyRevenueTable points={points} />}
            </>
          )}
        </Section>
        <OwnerPaymentSettings />
      </div>
    </>
  );
}
