import { Alert, Button, Skeleton } from 'antd';
import { addDaysToDateStr, toVnParts, type RevenuePoint } from '@sango/shared';
import { lazy, Suspense, useState } from 'react';
import { getErrorMessage } from '@/common/api/errors';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { formatCurrency, formatDate } from '@/common/utils/format';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import { useGetRevenueQuery } from '../api/statsApi';
import OwnerPaymentSettings from '../components/OwnerPaymentSettings';
import styles from './OwnerRevenuePage.module.css';

const RevenueChart = lazy(() => import('../components/RevenueChart'));
const formatPercent = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 });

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
  if (previousRevenue === 0) {
    return <p className={styles.comparison}>Cùng kỳ tháng trước chưa có doanh thu để so sánh</p>;
  }

  const change = (revenue - previousRevenue) / previousRevenue;
  const magnitude = Math.abs(change);
  const percentage = magnitude > 0 && magnitude < 0.001
    ? 'dưới 0,1%'
    : formatPercent.format(magnitude);
  const label = change === 0 ? 'Không đổi (0%)' : `${change > 0 ? 'Tăng' : 'Giảm'} ${percentage}`;

  return (
    <p className={styles.comparison} data-change={change > 0 ? 'up' : change < 0 ? 'down' : undefined}>
      {`${label} so với cùng kỳ tháng trước`}
    </p>
  );
}

function DailyRevenueTable({ points }: { points: RevenuePoint[] }) {
  return (
    <table className={styles.dailyRevenue} aria-label="Doanh thu từng ngày">
      <thead>
        <tr>
          <th scope="col">Ngày chơi</th>
          <th scope="col">Doanh thu</th>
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
  useDocumentTitle('Doanh thu');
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
      <PageHeader title="Doanh thu" />
      <div className={styles.pageGrid}>
        <Section
          title={month ? 'Doanh thu tháng này' : 'Doanh thu 7 ngày qua'}
          className={styles.report}
          extra={
            <div className={styles.rangeButtons} role="group" aria-label="Khoảng thời gian">
              <Button
                size="small"
                type={view === 'week' ? 'primary' : 'default'}
                aria-pressed={view === 'week'}
                onClick={() => setView('week')}
              >
                7 ngày
              </Button>
              <Button
                size="small"
                type={view === 'month' ? 'primary' : 'default'}
                aria-pressed={view === 'month'}
                onClick={() => setView('month')}
              >
                Tháng này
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
              title={getErrorMessage(error)}
              action={<Button onClick={() => void refetch()}>Thử lại</Button>}
            />
          ) : isLoading || !currentData ? (
            <Skeleton active paragraph={{ rows: 6 }} />
          ) : (
            <>
              <dl className={styles.totals}>
                <div>
                  <dt>Tổng doanh thu</dt>
                  <dd>{formatCurrency(totalRevenue)}</dd>
                </div>
                <div>
                  <dt>Đơn đã hoàn thành</dt>
                  <dd>{totalBookings.toLocaleString('vi-VN')}</dd>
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
              <p className={styles.caption}>Tính theo ngày chơi của các đơn đã hoàn thành.</p>
              <Suspense fallback={<Skeleton active paragraph={{ rows: 4 }} />}>
                <RevenueChart points={points} />
              </Suspense>
              {month ? (
                <details className={styles.dailyDetails}>
                  <summary>Xem doanh thu từng ngày</summary>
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
