import { Alert, Button, DatePicker, Empty, Select, Skeleton, Space } from 'antd';
import { BankOutlined, DownloadOutlined, ReloadOutlined } from '@ant-design/icons';
import { addDaysToDateStr, toVnParts, type RevenuePoint } from '@sango/shared';
import { skipToken } from '@reduxjs/toolkit/query';
import dayjs from 'dayjs';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { getErrorMessage } from '@/common/api/errors';
import { useAppSelector } from '@/app/hooks';
import { useLanguage, type Language } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { formatCurrency, formatDate } from '@/common/utils/format';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import { useListOwnerVenuesQuery } from '@/features/owner-venues';
import { selectCurrentUser } from '@/features/auth/model/authSlice';
import { useGetRevenueQuery } from '../api/statsApi';
import {
  useGetBankHubStatusQuery,
  useGetOwnerPaymentSettingsQuery,
} from '../api/paymentSettingsApi';
import OwnerPaymentSettings from '../components/OwnerPaymentSettings';
import styles from './OwnerRevenuePage.module.css';

const RevenueChart = lazy(() => import('../components/RevenueChart'));
type Preset = 'week' | '30days' | 'month' | 'previous' | 'custom';

function downloadReport(points: RevenuePoint[], from: string, to: string, language: Language) {
  const header =
    language === 'en' ? ['Play date', 'Bookings', 'Revenue'] : ['Ngày chơi', 'Số đơn', 'Doanh thu'];
  const rows = [
    header,
    ...points.map((p) => [p.period, String(p.bookingCount), String(p.revenue)]),
  ];
  const csv = '\ufeff' + rows.map((row) => row.join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = language === 'en' ? `revenue-${from}-${to}.csv` : `doanh-thu-${from}-${to}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Doanh thu', 'Revenue'));
  const [searchParams] = useSearchParams();
  const bankhubReturn = searchParams.get('bankhub');
  const today = toVnParts(new Date()).dateStr;
  const [view, setView] = useState<Preset>('week');
  const [venueId, setVenueId] = useState<string>();
  const [custom, setCustom] = useState<[string, string]>([addDaysToDateStr(today, -6), today]);
  const [editingPayment, setEditingPayment] = useState(() => Boolean(bankhubReturn));
  const ownerId = useAppSelector(selectCurrentUser)?.id;
  const payment = useGetOwnerPaymentSettingsQuery(ownerId ?? skipToken);
  const bankHub = useGetBankHubStatusQuery(ownerId ?? skipToken);

  useEffect(() => {
    if (!bankhubReturn) return;
    queueMicrotask(() => setEditingPayment(true));
  }, [bankhubReturn]);
  const showPaymentSettings = editingPayment || Boolean(bankhubReturn);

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
  const numberLocale = language === 'en' ? 'en-US' : 'vi-VN';
  const updated = fulfilledTimeStamp
    ? new Intl.DateTimeFormat(numberLocale, {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
      }).format(fulfilledTimeStamp)
    : '–';

  if (showPaymentSettings)
    return (
      <div className={styles.settingsPage}>
        <Button type="link" onClick={() => setEditingPayment(false)}>
          {tx('Doanh thu / Thanh toán', 'Revenue / Payment')}
        </Button>
        <PageHeader
          title={tx('Thông tin nhận tiền', 'Payout details')}
          description={tx(
            'Khách sẽ thấy thông tin này khi chuyển khoản đặt sân.',
            'Customers will see these details when paying by bank transfer.',
          )}
        />
        <OwnerPaymentSettings
          onCancel={() => setEditingPayment(false)}
          onSaved={() => {
            if (!(bankHub.currentData?.mode && !bankHub.currentData.linked)) {
              setEditingPayment(false);
            }
          }}
        />
      </div>
    );

  return (
    <div className={styles.page}>
      <PageHeader
        title={tx('Doanh thu', 'Revenue')}
        description={tx(
          'Theo dõi doanh thu và số đơn đã hoàn thành của các sân.',
          'Track revenue and completed bookings across your venues.',
        )}
        extra={
          <Space orientation="horizontal" wrap>
            <Button
              icon={<BankOutlined aria-hidden="true" />}
              onClick={() => setEditingPayment(true)}
            >
              {tx('Cài đặt thanh toán', 'Payment settings')}
            </Button>
            <Button
              icon={<DownloadOutlined />}
              disabled={!currentData || isError}
              onClick={() => downloadReport(points, from, to, language)}
            >
              {tx('Xuất CSV', 'Export CSV')}
            </Button>
          </Space>
        }
      />
      <div className={styles.venueFilter}>
        <Select
          aria-label={tx('Chọn cụm sân', 'Select venue')}
          value={venueId ?? ''}
          onChange={(value) => setVenueId(value || undefined)}
          options={[
            { value: '', label: tx('Tất cả sân', 'All venues') },
            ...(venues.data ?? []).map((venue) => ({ value: venue.id, label: venue.name })),
          ]}
        />
      </div>
      <div className={styles.toolbar}>
        <div className={styles.range}>
          <div className={styles.rangeButtons} role="group" aria-label={tx('Khoảng thời gian', 'Date range')}>
            {(
              [
                ['week', tx('7 ngày', '7 days')],
                ['30days', tx('30 ngày', '30 days')],
                ['month', tx('Tháng này', 'This month')],
                ['previous', tx('Tháng trước', 'Last month')],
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
            aria-label={tx('Khoảng ngày doanh thu', 'Revenue date range')}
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
          <span>{tx(`Cập nhật lúc ${updated}`, `Updated at ${updated}`)}</span>
          <Button icon={<ReloadOutlined />} loading={isFetching} onClick={() => void refetch()}>
            {tx('Làm mới', 'Refresh')}
          </Button>
        </div>
      </div>
      {isError ? (
        <Alert
          type="error"
          showIcon
          title={getErrorMessage(error, language)}
          action={<Button onClick={() => void refetch()}>{tx('Thử lại', 'Retry')}</Button>}
        />
      ) : !currentData ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : (
        <>
          <dl className={styles.totals}>
            <div>
              <dt>{tx('Doanh thu đã ghi nhận', 'Recorded revenue')}</dt>
              <dd>
                {formatCurrency(totalRevenue)}
                <span>{tx('Tính theo ngày chơi trong kỳ', 'Based on play dates in this period')}</span>
              </dd>
            </div>
            <div>
              <dt>{tx('Đơn hoàn thành', 'Completed bookings')}</dt>
              <dd>
                {totalBookings.toLocaleString(numberLocale)}
                <span>{tx('Trong khoảng thời gian đã chọn', 'Within the selected date range')}</span>
              </dd>
            </div>
            <div>
              <dt>{tx('Giá trị trung bình / đơn', 'Average value / booking')}</dt>
              <dd>
                {formatCurrency(totalBookings ? Math.round(totalRevenue / totalBookings) : 0)}
                <span>{tx('Doanh thu / số đơn', 'Revenue / bookings')}</span>
              </dd>
            </div>
            <div>
              <dt>{tx('Doanh thu dự kiến', 'Expected revenue')}</dt>
              <dd>
                {formatCurrency(currentData.expectedRevenue)}
                <span>{tx('Từ tất cả đơn đã xác nhận sắp tới', 'From all upcoming confirmed bookings')}</span>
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
            <Section title={tx('Xu hướng doanh thu', 'Revenue trend')} className={styles.report}>
              {totalRevenue > 0 ? (
                <Suspense fallback={<Skeleton active />}>
                  <RevenueChart points={points} />
                </Suspense>
              ) : (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={tx(
                    'Chưa ghi nhận doanh thu trong khoảng này.',
                    'No revenue recorded in this period.',
                  )}
                />
              )}
            </Section>
            <Section title={tx('Chi tiết theo ngày', 'Daily breakdown')} className={styles.report}>
              <div className={styles.tableWrap}>
                <table className={styles.dailyRevenue} aria-label={tx('Doanh thu từng ngày', 'Daily revenue')}>
                  <thead>
                    <tr>
                      <th scope="col">{tx('Ngày chơi', 'Play date')}</th>
                      <th scope="col">{tx('Số đơn', 'Bookings')}</th>
                      <th scope="col">{tx('Doanh thu', 'Revenue')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {points.map((point) => (
                      <tr key={point.period}>
                        <th scope="row">
                          <time dateTime={point.period}>{formatDate(point.period)}</time>
                        </th>
                        <td>{point.bookingCount.toLocaleString(numberLocale)}</td>
                        <td>{formatCurrency(point.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th scope="row">{tx('Tổng', 'Total')}</th>
                      <td>{totalBookings.toLocaleString(numberLocale)}</td>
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
            ? tx(
                `Nhận tiền qua ${payment.currentData.bankName} · ${payment.currentData.accountNumber}. `,
                `Receiving via ${payment.currentData.bankName} · ${payment.currentData.accountNumber}. `,
              )
            : ''}
          {tx(
            'Thông tin chuyển khoản được quản lý trong phần cài đặt.',
            'Bank transfer details are managed in payment settings.',
          )}
        </span>
        <Button type="link" onClick={() => setEditingPayment(true)}>
          {tx('Mở cài đặt thanh toán', 'Open payment settings')}
        </Button>
      </div>
    </div>
  );
}
