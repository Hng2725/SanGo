import { Alert, Button, DatePicker, Empty, Select, Skeleton } from 'antd';
import { DownloadOutlined, ReloadOutlined } from '@ant-design/icons';
import { addDaysToDateStr, toVnParts, type RevenuePoint } from '@sango/shared';
import { skipToken } from '@reduxjs/toolkit/query';
import dayjs from 'dayjs';
import { lazy, Suspense, useState } from 'react';
import { getErrorMessage } from '@/common/api/errors';
import { useAppSelector } from '@/app/hooks';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { formatCurrency, formatDate } from '@/common/utils/format';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import { useListOwnerVenuesQuery } from '@/features/owner-venues';
import { selectCurrentUser } from '@/features/auth/model/authSlice';
import { useGetRevenueQuery } from '../api/statsApi';
import { useGetOwnerPaymentSettingsQuery } from '../api/paymentSettingsApi';
import OwnerPaymentSettings from '../components/OwnerPaymentSettings';
import styles from './OwnerRevenuePage.module.css';

const RevenueChart = lazy(() => import('../components/RevenueChart'));
type Preset = 'week' | '30days' | 'month' | 'previous' | 'custom';

function downloadReport(points: RevenuePoint[], from: string, to: string) {
  const rows = [
    ['Ngày chơi', 'Số đơn', 'Doanh thu'],
    ...points.map((p) => [p.period, String(p.bookingCount), String(p.revenue)]),
  ];
  const csv = '\ufeff' + rows.map((row) => row.join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `doanh-thu-${from}-${to}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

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

export default function OwnerRevenuePage() {
  const { tx } = useLanguage();
  useDocumentTitle(tx('Doanh thu', 'Revenue'));
  const today = toVnParts(new Date()).dateStr;
  const [view, setView] = useState<Preset>('week');
  const [venueId, setVenueId] = useState<string>();
  const [custom, setCustom] = useState<[string, string]>([addDaysToDateStr(today, -6), today]);
  const [editingPayment, setEditingPayment] = useState(false);
  const ownerId = useAppSelector(selectCurrentUser)?.id;
  const payment = useGetOwnerPaymentSettingsQuery(ownerId ?? skipToken);
  const month = view === 'month' ? monthToDate(today) : null;
  const monthStart = `${today.slice(0, 7)}-01`;
  const previousEnd = addDaysToDateStr(monthStart, -1);
  const [from, to] =
    view === 'month'
      ? [monthStart, today]
      : view === 'previous'
        ? [`${previousEnd.slice(0, 7)}-01`, previousEnd]
        : view === 'custom'
          ? custom
          : [addDaysToDateStr(today, view === 'week' ? -6 : -29), today];
  const venues = useListOwnerVenuesQuery();
  const { currentData, isFetching, isError, error, refetch, fulfilledTimeStamp } =
    useGetRevenueQuery({ from, to, groupBy: 'day', ...(venueId ? { venueId } : {}) });
  const comparison = useGetRevenueQuery(
    month
      ? {
          from: month.comparisonFrom,
          to: month.comparisonTo,
          groupBy: 'day',
          ...(venueId ? { venueId } : {}),
        }
      : skipToken,
  );
  const previousRevenue = comparison.currentData?.totalRevenue ?? 0;
  const points = currentData?.points ?? [];
  const totalRevenue = points.reduce((sum, point) => sum + point.revenue, 0);
  const totalBookings = points.reduce((sum, point) => sum + point.bookingCount, 0);
  const updated = fulfilledTimeStamp
    ? new Intl.DateTimeFormat('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
      }).format(fulfilledTimeStamp)
    : '–';

  if (editingPayment)
    return (
      <div className={styles.settingsPage}>
        <Button type="link" onClick={() => setEditingPayment(false)}>
          Doanh thu / Thanh toán
        </Button>
        <PageHeader
          title="Thông tin nhận tiền"
          description="Khách sẽ thấy thông tin này khi chuyển khoản đặt sân."
        />
        <OwnerPaymentSettings onCancel={() => setEditingPayment(false)} onSaved={() => setEditingPayment(false)} />
      </div>
    );

  return (
    <div className={styles.page}>
      <PageHeader
        title="Doanh thu"
        description="Theo dõi doanh thu và số đơn đã hoàn thành của các sân."
        extra={
          <Button
            icon={<DownloadOutlined />}
            disabled={!currentData || isError}
            onClick={() => downloadReport(points, from, to)}
          >
            Xuất CSV
          </Button>
        }
      />
      <div className={styles.venueFilter}>
        <Select
          aria-label="Chọn cụm sân"
          value={venueId ?? ''}
          onChange={(value) => setVenueId(value || undefined)}
          options={[
            { value: '', label: 'Tất cả sân' },
            ...(venues.data ?? []).map((venue) => ({ value: venue.id, label: venue.name })),
          ]}
        />
      </div>
      <div className={styles.toolbar}>
        <div className={styles.range}>
          <div className={styles.rangeButtons} role="group" aria-label="Khoảng thời gian">
            {(
              [
                ['week', '7 ngày'],
                ['30days', '30 ngày'],
                ['month', 'Tháng này'],
                ['previous', 'Tháng trước'],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                type={view === key ? 'primary' : 'text'}
                aria-pressed={view === key}
                onClick={() => setView(key)}
              >
                {label}
              </Button>
            ))}
          </div>
          <DatePicker.RangePicker
            aria-label="Khoảng ngày doanh thu"
            value={[dayjs(from), dayjs(to)]}
            format="DD/MM/YYYY"
            allowClear={false}
            maxDate={dayjs(today)}
            onChange={(dates) => {
              if (dates?.[0] && dates[1]) {
                setCustom([dates[0].format('YYYY-MM-DD'), dates[1].format('YYYY-MM-DD')]);
                setView('custom');
              }
            }}
            disabledDate={(date, info) =>
              Boolean(info.from && Math.abs(date.diff(info.from, 'day')) > 91)
            }
          />
        </div>
        <div className={styles.actions}>
          <span>Cập nhật lúc {updated}</span>
          <Button icon={<ReloadOutlined />} loading={isFetching} onClick={() => void refetch()}>
            Làm mới
          </Button>
        </div>
      </div>
      {isError ? (
        <Alert
          type="error"
          showIcon
          title={getErrorMessage(error)}
          action={<Button onClick={() => void refetch()}>Thử lại</Button>}
        />
      ) : !currentData ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : (
        <>
          <dl className={styles.totals}>
            <div>
              <dt>Doanh thu đã ghi nhận</dt>
              <dd>
                {formatCurrency(totalRevenue)}
                <span>Tính theo ngày chơi trong kỳ</span>
              </dd>
            </div>
            <div>
              <dt>Đơn hoàn thành</dt>
              <dd>
                {totalBookings.toLocaleString('vi-VN')}
                <span>Trong khoảng thời gian đã chọn</span>
              </dd>
            </div>
            <div>
              <dt>Giá trị trung bình / đơn</dt>
              <dd>
                {formatCurrency(totalBookings ? Math.round(totalRevenue / totalBookings) : 0)}
                <span>Doanh thu / số đơn</span>
              </dd>
            </div>
            <div>
              <dt>Doanh thu dự kiến</dt>
              <dd>
                {formatCurrency(currentData.expectedRevenue)}
                <span>Từ tất cả đơn đã xác nhận sắp tới</span>
              </dd>
            </div>
          </dl>
          {month && (
            <Section title={tx('So với cùng kỳ tháng trước', 'Compared with the same period last month')}>
              {comparison.isFetching && !comparison.currentData ? (
                <Skeleton active paragraph={{ rows: 1 }} />
              ) : (
                <>
                  <MonthComparison revenue={totalRevenue} previousRevenue={previousRevenue} />
                  <p className={styles.comparisonPeriod}>
                    {formatDate(month.comparisonFrom)} – {formatDate(month.comparisonTo)}
                    {' · '}{formatCurrency(previousRevenue)}
                  </p>
                </>
              )}
            </Section>
          )}
          <div className={styles.breakdown}>
            <Section title="Xu hướng doanh thu" className={styles.report}>
              {totalRevenue > 0 ? (
                <Suspense fallback={<Skeleton active />}>
                  <RevenueChart points={points} />
                </Suspense>
              ) : (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="Chưa ghi nhận doanh thu trong khoảng này."
                />
              )}
            </Section>
            <Section title="Chi tiết theo ngày" className={styles.report}>
              <div className={styles.tableWrap}>
                <table className={styles.dailyRevenue} aria-label="Doanh thu từng ngày">
                  <thead>
                    <tr>
                      <th scope="col">Ngày chơi</th>
                      <th scope="col">Số đơn</th>
                      <th scope="col">Doanh thu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {points.map((point) => (
                      <tr key={point.period}>
                        <th scope="row">
                          <time dateTime={point.period}>{formatDate(point.period)}</time>
                        </th>
                        <td>{point.bookingCount.toLocaleString('vi-VN')}</td>
                        <td>{formatCurrency(point.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th scope="row">Tổng</th>
                      <td>{totalBookings.toLocaleString('vi-VN')}</td>
                      <td>{formatCurrency(totalRevenue)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Section>
          </div>
        </>
      )}
      <div className={styles.paymentBar}>
        <span>
          {payment.currentData
            ? `Nhận tiền qua ${payment.currentData.bankName} · ${payment.currentData.accountNumber}. `
            : ''}
          Thông tin chuyển khoản được quản lý trong phần cài đặt.
        </span>
        <Button type="link" onClick={() => setEditingPayment(true)}>
          Mở cài đặt thanh toán
        </Button>
      </div>
    </div>
  );
}
