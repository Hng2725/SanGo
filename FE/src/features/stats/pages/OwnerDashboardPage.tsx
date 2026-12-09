import { Alert, Avatar, Button, Empty, Skeleton, Typography } from 'antd';
import {
  CalendarOutlined,
  CaretDownOutlined,
  CaretUpOutlined,
  CommentOutlined,
  ExclamationCircleOutlined,
  ReloadOutlined,
  ScheduleOutlined,
  StarOutlined,
} from '@ant-design/icons';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { addDaysToDateStr, toVnParts, vnDateMinuteToUtc } from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { getVenueStatusLabel } from '@/common/i18n/labels';
import { formatCompactCurrency, formatDateTime } from '@/common/utils/format';
import { CourtLines } from '@/components/branding/CourtLines';
import { BookingChart } from '@/components/charts/BookingChart';
import { StatusDot } from '@/components/feedback/StatusDot';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import { useListOwnerVenuesQuery } from '@/features/owner-venues';
import { useGetOwnerBookingsPageQuery } from '@/features/owner-bookings/api/ownerBookingsApi';
import { useGetOwnerSummaryQuery, useGetRevenueQuery } from '../api/statsApi';
import './OwnerDashboardPage.css';

export default function OwnerDashboardPage() {
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Tổng quan chủ sân', 'Owner dashboard'));
  const [rangeKey, setRangeKey] = useState<7 | 14>(7);
  const today = toVnParts(new Date()).dateStr;
  const range = useMemo(
    () => ({ from: addDaysToDateStr(today, 1 - rangeKey), to: today }),
    [today, rangeKey],
  );
  const venues = useListOwnerVenuesQuery();
  const summary = useGetOwnerSummaryQuery(undefined, { pollingInterval: 60000 });
  const revenue = useGetRevenueQuery({ ...range, groupBy: 'day' }, { pollingInterval: 60000 });
  const pending = useGetOwnerBookingsPageQuery(
    { page: 1, pageSize: 3, status: 'PENDING' },
    { pollingInterval: 60000 },
  );
  const points = revenue.currentData?.points ?? [];
  const days = points.map((point) => ({ date: point.period, bookings: point.bookingCount }));
  const total = points.reduce((sum, point) => sum + point.bookingCount, 0);
  const isRefreshing =
    summary.isFetching || revenue.isFetching || pending.isFetching || venues.isFetching;
  const refresh = () => {
    void summary.refetch();
    void revenue.refetch();
    void pending.refetch();
    void venues.refetch();
  };
  const locale = language === 'en' ? 'en-GB' : 'vi-VN';
  const todayText = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(vnDateMinuteToUtc(today, 0));
  const updatedText = summary.fulfilledTimeStamp
    ? new Intl.DateTimeFormat(locale, {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
      }).format(summary.fulfilledTimeStamp)
    : '–';
  const data = summary.data;

  return (
    <div className="owner-overview">
      <PageHeader
        title={tx('Tổng quan', 'Dashboard')}
        description={tx(
          'Hoạt động đặt sân tại các cụm sân của bạn.',
          'Booking activity across your venues.',
        )}
        extra={
          <div className="dashboard-refresh">
            <Typography.Text type="secondary">
              {tx(`Cập nhật lúc ${updatedText}`, `Updated at ${updatedText}`)}
            </Typography.Text>
            <Button icon={<ReloadOutlined />} loading={isRefreshing} onClick={refresh}>
              {tx('Làm mới', 'Refresh')}
            </Button>
          </div>
        }
      />
      {summary.isLoading ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : summary.isError || !data ? (
        <Alert
          type="error"
          showIcon
          title={getErrorMessage(summary.error, language)}
          action={<Button onClick={() => void summary.refetch()}>{tx('Thử lại', 'Retry')}</Button>}
        />
      ) : (
        <>
          <section className="scoreboard" aria-label={tx('Tổng quan hôm nay', "Today's overview")}>
            <CourtLines className="scoreboard-court" />
            <div className="scoreboard-heading">
              <span>
                <CalendarOutlined /> {tx(`Hôm nay, ${todayText}`, `Today, ${todayText}`)}
              </span>
              <span className="live-status">
                <i aria-hidden="true" />
                {tx('Đang cập nhật', 'Live')}
              </span>
            </div>
            <div className="scoreboard-grid">
              <div>
                <small>{tx('Lượt đặt mới', 'New bookings')}</small>
                <strong>{data.newBookings}</strong>
                <span className={data.newBookingsDelta < 0 ? 'scoreboard-down' : 'scoreboard-up'}>
                  {data.newBookingsDelta < 0 ? <CaretDownOutlined /> : <CaretUpOutlined />}
                  {tx(
                    `${Math.abs(data.newBookingsDelta)} so với hôm qua`,
                    `${Math.abs(data.newBookingsDelta)} vs yesterday`,
                  )}
                </span>
              </div>
              <div>
                <small>{tx('Tỉ lệ lấp sân', 'Occupancy rate')}</small>
                <strong>
                  {data.occupancyRate == null ? '–' : `${Math.round(data.occupancyRate * 100)}%`}
                </strong>
                {data.occupancyRate == null ? (
                  <span>{tx('Chưa có khung giờ hoạt động', 'No operating slots today')}</span>
                ) : (
                  <div
                    className="scoreboard-meter"
                    role="progressbar"
                    aria-label={tx('Tỉ lệ lấp sân hôm nay', "Today's occupancy rate")}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(data.occupancyRate * 100)}
                  >
                    <span style={{ width: `${Math.round(data.occupancyRate * 100)}%` }} />
                  </div>
                )}
              </div>
              <div>
                <small>{tx('Doanh thu hôm nay', "Today's revenue")}</small>
                <strong>{formatCompactCurrency(data.todayRevenue, language)}</strong>
                {data.revenueDeltaPct == null ? (
                  <span>{tx('Hôm qua chưa có doanh thu', 'No revenue yesterday')}</span>
                ) : (
                  <span className={data.revenueDeltaPct < 0 ? 'scoreboard-down' : 'scoreboard-up'}>
                    {data.revenueDeltaPct < 0 ? <CaretDownOutlined /> : <CaretUpOutlined />}
                    {tx(
                      `${Math.abs(data.revenueDeltaPct)}% so với hôm qua`,
                      `${Math.abs(data.revenueDeltaPct)}% vs yesterday`,
                    )}
                  </span>
                )}
              </div>
              <div>
                <small>{tx('Đơn chờ chủ sân xác nhận', 'Pending confirmation')}</small>
                <strong>{data.pendingCount}</strong>
                <span className="scoreboard-down">
                  <ExclamationCircleOutlined />{' '}
                  {tx(
                    `${data.startingSoon} đơn sắp tới giờ chơi`,
                    `${data.startingSoon} bookings starting soon`,
                  )}
                </span>
              </div>
            </div>
          </section>

          <div className="dashboard-grid">
            <Section
              title={tx(`Lượt đặt ${rangeKey} ngày qua`, `Bookings over the last ${rangeKey} days`)}
              className="chart-section"
              extra={
                <div className="owner-chart-controls">
                  <div role="group" aria-label={tx('Khoảng thời gian', 'Time range')}>
                    {[7, 14].map((value) => (
                      <Button
                        key={value}
                        size="small"
                        type={rangeKey === value ? 'primary' : 'default'}
                        aria-pressed={rangeKey === value}
                        onClick={() => setRangeKey(value === 14 ? 14 : 7)}
                      >
                        {tx(`${value} ngày`, `${value} days`)}
                      </Button>
                    ))}
                  </div>
                  <span className="section-meta">
                    {revenue.isError
                      ? tx('Chưa có số liệu', 'No data yet')
                      : tx(`Tổng ${total} lượt`, `Total ${total} bookings`)}
                  </span>
                </div>
              }
            >
              {revenue.isFetching && !revenue.currentData ? (
                <Skeleton active paragraph={{ rows: 6 }} />
              ) : revenue.isError ? (
                <Alert
                  type="error"
                  showIcon
                  title={getErrorMessage(revenue.error, language)}
                  action={<Button onClick={() => void revenue.refetch()}>{tx('Thử lại', 'Retry')}</Button>}
                />
              ) : (
                <>
                  <p className="owner-chart-caption">
                    {tx('Số lượt đặt đã hoàn thành theo ngày chơi.', 'Completed bookings by play date.')}
                  </p>
                  <BookingChart
                    days={days}
                    label={tx(
                      `Lượt đặt đã hoàn thành trong ${rangeKey} ngày qua`,
                      `Completed bookings in the last ${rangeKey} days`,
                    )}
                  />
                </>
              )}
            </Section>

            <Section title={tx('Việc cần xử lý', 'Needs attention')} className="attention-section">
              <div className="attention-group-heading">
                <span className="attention-icon attention-owner">
                  <ScheduleOutlined />
                </span>
                <strong>{tx('Đơn chờ xác nhận', 'Pending bookings')}</strong>
                <b>{data.pendingCount}</b>
              </div>
              {pending.isLoading ? (
                <Skeleton active paragraph={{ rows: 2 }} />
              ) : pending.isError ? (
                <Alert
                  type="error"
                  showIcon
                  title={getErrorMessage(pending.error, language)}
                  action={<Button onClick={() => void pending.refetch()}>{tx('Thử lại', 'Retry')}</Button>}
                />
              ) : (
                <ul className="pending-owner-list">
                  {pending.data?.items.slice(0, 2).map((item) => (
                    <li key={item.id}>
                      <Avatar className="role-avatar role-avatar-customer" size={34}>
                        {item.customer.fullName.trim().slice(0, 1)}
                      </Avatar>
                      <span className="pending-owner-name">
                        <strong>{item.customer.fullName}</strong>
                        <small>
                          {item.venue.name} / {item.court.name}
                        </small>
                        <small>{formatDateTime(item.startAt)}</small>
                      </span>
                      <Link to={`/owner/bookings?highlight=${item.id}`} viewTransition>
                        {tx('Xem', 'View')}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <Link to="/owner/bookings?status=PENDING" className="attention-more" viewTransition>
                {tx('Xem các đơn chờ xác nhận', 'View pending bookings')}
              </Link>
              <div className="attention-divider" />
              <div className="attention-group-heading">
                <span className="attention-icon attention-owner">
                  <CommentOutlined />
                </span>
                <strong>{tx('Đánh giá của khách', 'Customer reviews')}</strong>
              </div>
              <Link to="/owner/reviews" className="attention-more" viewTransition>
                {tx('Xem và phản hồi đánh giá', 'View and reply to reviews')}
              </Link>
            </Section>
          </div>

          <Section
            title={tx('Sân của tôi', 'My venues')}
            extra={
              <span className="section-meta">
                {venues.isError
                  ? tx('Chưa có số liệu', 'No data yet')
                  : tx(
                      `${venues.data?.length ?? 0} cụm sân`,
                      `${venues.data?.length ?? 0} ${venues.data?.length === 1 ? 'venue' : 'venues'}`,
                    )}
              </span>
            }
          >
            {venues.isLoading ? (
              <Skeleton active />
            ) : venues.isError ? (
              <Alert
                type="error"
                showIcon
                title={getErrorMessage(venues.error, language)}
                action={<Button onClick={() => void venues.refetch()}>{tx('Thử lại', 'Retry')}</Button>}
              />
            ) : venues.data?.length ? (
              <ul className="owner-venue-list">
                {venues.data.map((venue) => (
                  <li className="owner-venue-row" key={venue.id}>
                    <div className="owner-venue-name">
                      <strong>{venue.name}</strong>
                      <small>
                        {venue.district}, {venue.city}
                      </small>
                    </div>
                    <StatusDot
                      label={
                        language === 'en'
                          ? getVenueStatusLabel(venue.status, language)
                          : venue.status === 'ACTIVE'
                            ? 'Đang hoạt động'
                            : 'Đã ẩn'
                      }
                      tone={venue.status === 'ACTIVE' ? 'success' : 'muted'}
                    />
                    <span className="owner-venue-rating">
                      <StarOutlined />{' '}
                      {venue.reviewCount
                        ? venue.avgRating.toFixed(1)
                        : tx('Chưa có đánh giá', 'No reviews yet')}
                    </span>
                    <Link to={`/owner/venues/${venue.id}`} viewTransition>
                      {tx('Quản lý', 'Manage')}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty description={tx('Bạn chưa có cụm sân nào', 'You have no venues yet')}>
                <Link to="/owner/venues/new">{tx('Thêm cụm sân', 'Add venue')}</Link>
              </Empty>
            )}
          </Section>
        </>
      )}
    </div>
  );
}
