import { useState } from 'react';
import { Alert, App, Avatar, Button, Input, Skeleton, Table, Tooltip, Typography } from 'antd';
import {
  CalendarOutlined,
  CaretDownOutlined,
  CaretUpOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  ReloadOutlined,
  UserAddOutlined,
  StarFilled,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { Link } from 'react-router';
import {
  BOOKING_STATUSES,
  type AdminOverviewDto,
  type BookingStatus,
  type UserDto,
} from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { getBookingStatusLabel, getSportLabel } from '@/common/i18n/labels';
import { formatCompactCurrency, formatCurrency } from '@/common/utils/format';
import { ConfirmAction } from '@/components/feedback/ConfirmAction';
import { CourtLines } from '@/components/branding/CourtLines';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import { SportIcon } from '@/components/icons/SportIcon';
import { useApproveOwnerMutation, useUsersQuery } from '@/features/admin-users/api/adminUsersApi';
import { useOverviewQuery } from '../api/adminDashboardApi';
import { BookingChart } from '../components/BookingChart';
import { RecentAuditLogsSection } from '../components/RecentAuditLogsSection';

dayjs.extend(relativeTime);
type PendingAction = { user: UserDto; decision: 'APPROVED' | 'REJECTED' };
const statusTone: Record<BookingStatus, string> = {
  PENDING: 'warning',
  CONFIRMED: 'success',
  COMPLETED: 'done',
  NO_SHOW: 'error',
  CANCELLED: 'muted',
  REJECTED: 'error',
};

export default function AdminDashboardPage() {
  const { language, tx } = useLanguage();
  const numberLocale = language === 'en' ? 'en-US' : 'vi-VN';
  useDocumentTitle(tx('Tổng quan quản trị', 'Admin dashboard'));
  const { message } = App.useApp();
  const { data, error, isLoading, refetch, fulfilledTimeStamp } = useOverviewQuery(undefined, {
    pollingInterval: 60000,
  });
  const { data: pendingUsers } = useUsersQuery({
    page: 1,
    pageSize: 2,
    sort: 'newest',
    role: 'OWNER',
    ownerStatus: 'PENDING',
  });
  const [approveOwner, approvalState] = useApproveOwnerMutation();
  const [action, setAction] = useState<PendingAction | null>(null);
  const [note, setNote] = useState('');
  const [actionError, setActionError] = useState('');
  const submitAction = async () => {
    if (!action) return;
    if (action.decision === 'REJECTED' && note.trim().length < 3) {
      setActionError(
        tx(
          'Vui lòng nêu lý do từ chối, ít nhất 3 ký tự.',
          'Please provide a rejection reason of at least 3 characters.',
        ),
      );
      return;
    }
    try {
      await approveOwner({
        id: action.user.id,
        body: {
          decision: action.decision,
          ...(action.decision === 'REJECTED' ? { note: note.trim() } : {}),
        },
      }).unwrap();
      message.success(
        action.decision === 'APPROVED'
          ? tx('Đã duyệt chủ sân', 'Venue owner approved')
          : tx('Đã từ chối chủ sân', 'Venue owner rejected'),
      );
      setAction(null);
      setNote('');
      setActionError('');
    } catch (failure) {
      setActionError(getErrorMessage(failure, language));
    }
  };
  const openAction = (user: UserDto, decision: PendingAction['decision']) => {
    setAction({ user, decision });
    setNote('');
    setActionError('');
  };

  if (isLoading)
    return (
      <>
        <PageHeader
          title={tx('Tổng quan', 'Dashboard')}
          description={tx(
            'Hoạt động đặt sân trên toàn hệ thống.',
            'Court booking activity across the platform.',
          )}
        />
        <Skeleton active paragraph={{ rows: 12 }} />
      </>
    );
  if (error || !data)
    return (
      <>
        <PageHeader title={tx('Tổng quan', 'Dashboard')} />
        <Alert
          type="error"
          showIcon
          title={getErrorMessage(error, language)}
          action={<Button onClick={() => refetch()}>{tx('Thử lại', 'Retry')}</Button>}
        />
      </>
    );

  const totalBookings = data.last7Days.reduce((sum, day) => sum + day.bookings, 0);
  const totalStatuses = BOOKING_STATUSES.reduce(
    (sum, status) => sum + (data.bookingsByStatus[status] ?? 0),
    0,
  );
  const totalSport = data.bySport.reduce((sum, item) => sum + item.bookings, 0);
  const date = new Date(`${data.today.date}T00:00:00Z`);
  const todayText = new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
  const monthNumber = Number(data.today.date.slice(5, 7));
  const monthLabel =
    language === 'en'
      ? new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(date)
      : `Tháng ${monthNumber}`;

  return (
    <>
      <PageHeader
        title={tx('Tổng quan', 'Dashboard')}
        description={tx(
          'Hoạt động đặt sân trên toàn hệ thống.',
          'Court booking activity across the platform.',
        )}
        extra={
          <div className="dashboard-refresh">
            <Typography.Text type="secondary">
              {tx('Cập nhật lúc', 'Updated at')}{' '}
              {fulfilledTimeStamp
                ? new Date(fulfilledTimeStamp).toLocaleTimeString(
                    language === 'en' ? 'en-GB' : 'vi-VN',
                    {
                      hour: '2-digit',
                      minute: '2-digit',
                    },
                  )
                : '–'}
            </Typography.Text>
            <Button icon={<ReloadOutlined />} onClick={() => refetch()}>
              {tx('Làm mới', 'Refresh')}
            </Button>
          </div>
        }
      />
      <section className="scoreboard" aria-label={tx('Số liệu hôm nay', "Today's metrics")}>
        <CourtLines className="scoreboard-court" />
        <div className="scoreboard-heading">
          <span>
            <CalendarOutlined /> {tx('Hôm nay', 'Today')}, {todayText}
          </span>
          <span className="live-status">
            <i aria-hidden="true" />
            {tx('Đang cập nhật', 'Live')}
          </span>
        </div>
        <div className="scoreboard-grid">
          <div>
            <small>{tx('Lượt đặt mới', 'New bookings')}</small>
            <strong>{data.today.newBookings}</strong>
            <span className={data.today.newBookingsDelta < 0 ? 'scoreboard-down' : 'scoreboard-up'}>
              {data.today.newBookingsDelta < 0 ? <CaretDownOutlined /> : <CaretUpOutlined />}
              {Math.abs(data.today.newBookingsDelta)} {tx('so với hôm qua', 'vs yesterday')}
            </span>
          </div>
          <div>
            <small>{tx('Tỉ lệ lấp sân', 'Occupancy rate')}</small>
            <strong>
              {data.today.occupancyRate === null
                ? '–'
                : `${Math.round(data.today.occupancyRate * 100)}%`}
            </strong>
            {data.today.occupancyRate !== null && (
              <div className="scoreboard-meter">
                <span style={{ width: `${Math.round(data.today.occupancyRate * 100)}%` }} />
              </div>
            )}
          </div>
          <div>
            <small>{tx('Doanh thu hôm nay', "Today's revenue")}</small>
            <strong>{formatCompactCurrency(data.today.revenue, language)}</strong>
            {data.today.revenueDeltaPct === null ? (
              <span>{data.today.revenue > 0 ? tx('Mới', 'New') : '—'}</span>
            ) : (
              <span
                className={data.today.revenueDeltaPct < 0 ? 'scoreboard-down' : 'scoreboard-up'}
              >
                {data.today.revenueDeltaPct < 0 ? <CaretDownOutlined /> : <CaretUpOutlined />}
                {Math.abs(data.today.revenueDeltaPct)}% {tx('so với hôm qua', 'vs yesterday')}
              </span>
            )}
          </div>
          <div>
            <small>{tx('Đơn chờ chủ sân xác nhận', 'Pending owner confirmation')}</small>
            <strong>{data.today.pendingConfirm}</strong>
            <span className="scoreboard-down">
              <ExclamationCircleOutlined />
              {tx(
                `${data.today.startingSoon} đơn sắp tới giờ chơi`,
                `${data.today.startingSoon} starting soon`,
              )}
            </span>
          </div>
        </div>
      </section>
      <div className="dashboard-grid">
        <Section
          title={tx('Lượt đặt 7 ngày qua', 'Bookings (last 7 days)')}
          extra={
            <span className="section-meta">
              {tx(
                `Tổng ${totalBookings.toLocaleString('vi-VN')} lượt`,
                `Total ${totalBookings.toLocaleString('en-US')} bookings`,
              )}
            </span>
          }
          className="chart-section"
        >
          <BookingChart days={data.last7Days} />
        </Section>
        <Section title={tx('Việc cần xử lý', 'Needs attention')} className="attention-section">
          {data.pendingOwners === 0 && data.openComplaints === 0 ? (
            <div className="attention-clear">
              <CheckCircleOutlined />
              {tx('Không có việc nào cần xử lý.', 'Everything is up to date.')}
            </div>
          ) : (
            <>
              <div className="attention-group-heading">
                <span className="attention-icon attention-owner">
                  <UserAddOutlined />
                </span>
                <strong>{tx('Chủ sân chờ duyệt', 'Pending venue owners')}</strong>
                <b>{data.pendingOwners}</b>
              </div>
              <ul className="pending-owner-list">
                {pendingUsers?.items.map((user) => (
                  <li key={user.id}>
                    <Avatar className="role-avatar role-avatar-owner" size={34}>
                      {user.fullName.trim().slice(0, 1)}
                    </Avatar>
                    <span className="pending-owner-name">
                      <strong>{user.fullName}</strong>
                      <small>
                        {tx('Đăng ký', 'Registered')} {dayjs(user.createdAt).locale(language).fromNow()}
                      </small>
                    </span>
                    <span className="pending-owner-actions">
                      <Button
                        size="small"
                        type="primary"
                        onClick={() => openAction(user, 'APPROVED')}
                      >
                        {tx('Duyệt', 'Approve')}
                      </Button>
                      <Button size="small" onClick={() => openAction(user, 'REJECTED')}>
                        {tx('Từ chối', 'Reject')}
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
              {data.pendingOwners > 0 && (
                <Link className="attention-more" to="/admin/users?tab=pending" viewTransition>
                  {tx(
                    `Xem cả ${data.pendingOwners} chủ sân chờ duyệt`,
                    `View all ${data.pendingOwners} pending owners`,
                  )}
                </Link>
              )}
              <div className="attention-divider" />
              <div className="attention-group-heading">
                <span className="attention-icon attention-complaint">
                  <ExclamationCircleOutlined />
                </span>
                <strong>{tx('Khiếu nại đang mở', 'Open complaints')}</strong>
                <b>{data.openComplaints}</b>
              </div>
              {data.openComplaints > 0 && (
                <Link to="/admin/complaints" className="attention-complaints-link">
                  {tx('Xử lý khiếu nại', 'Handle complaints')}
                </Link>
              )}
            </>
          )}
        </Section>
      </div>
      <div className="dashboard-grid dashboard-grid-even">
        <Section
          title={tx('Lượt đặt theo môn', 'Bookings by sport')}
          extra={<span className="section-meta">{monthLabel}</span>}
        >
          {data.bySport.length ? (
            <div className="sport-list">
              {data.bySport.map((item) => (
                <div className="sport-list-row" key={item.sport}>
                  <span className="sport-list-icon">
                    <SportIcon sport={item.sport} size={17} decorative />
                  </span>
                  <strong>{getSportLabel(item.sport, language)}</strong>
                  <span className="sport-list-value">
                    {tx(
                      `${item.bookings} lượt (${totalSport ? Math.round((item.bookings / totalSport) * 100) : 0}%)`,
                      `${item.bookings} bookings (${totalSport ? Math.round((item.bookings / totalSport) * 100) : 0}%)`,
                    )}
                  </span>
                  <div className="sport-list-track">
                    <span
                      style={{ width: `${totalSport ? (item.bookings / totalSport) * 100 : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="section-empty">
              {tx('Chưa có lượt đặt trong tháng.', 'No bookings this month.')}
            </p>
          )}
        </Section>
        <Section
          title={tx('Đơn đặt theo trạng thái', 'Bookings by status')}
          extra={
            <span className="section-meta">
              {tx(
                `${totalStatuses.toLocaleString('vi-VN')} đơn`,
                `${totalStatuses.toLocaleString('en-US')} bookings`,
              )}
            </span>
          }
        >
          {totalStatuses > 0 ? (
            <>
              <div
                className="status-stack"
                role="img"
                aria-label={tx('Tỉ lệ đơn theo trạng thái', 'Booking share by status')}
              >
                {BOOKING_STATUSES.map((status) => (
                  <span
                    key={status}
                    className={`status-segment-${statusTone[status]}`}
                    style={{
                      width: `${((data.bookingsByStatus[status] ?? 0) / totalStatuses) * 100}%`,
                    }}
                  />
                ))}
              </div>
              <ul className="status-legend">
                {BOOKING_STATUSES.map((status) => (
                  <li key={status}>
                    <span className={`status-legend-dot status-segment-${statusTone[status]}`} />
                    <span>{getBookingStatusLabel(status, language)}</span>
                    <strong>
                      {(data.bookingsByStatus[status] ?? 0).toLocaleString(numberLocale)}
                    </strong>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="section-empty">{tx('Chưa có đơn đặt sân.', 'No bookings yet.')}</p>
          )}
        </Section>
      </div>
      <Section
        title={tx('Cụm sân nhiều lượt đặt nhất', 'Most booked venues')}
        extra={<span className="section-meta">{monthLabel}</span>}
        className="top-venues-section"
      >
        <Table<AdminOverviewDto['topVenues'][number]>
          rowKey="id"
          size="middle"
          pagination={false}
          dataSource={data.topVenues}
          scroll={{ x: 1000 }}
          tableLayout="fixed"
          columns={[
            {
              title: <span className="venue-name-heading">{tx('Cụm sân', 'Venue')}</span>,
              width: 320,
              render: (_, venue) => (
                <Link
                  className="venue-table-name"
                  to={`/venues/${venue.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span className="venue-thumbnail">
                    {venue.imageUrl ? (
                      <img src={venue.imageUrl} alt="" loading="lazy" width={64} height={44} />
                    ) : (
                      venue.sports[0] && <SportIcon sport={venue.sports[0]} size={22} decorative />
                    )}
                  </span>
                  <span>
                    <strong>{venue.name}</strong>
                    <small>
                      {venue.district}, {venue.city}
                    </small>
                  </span>
                </Link>
              ),
            },
            {
              title: tx('Môn', 'Sports'),
              width: 100,
              render: (_, venue) => (
                <span className="venue-sports">
                  {venue.sports.map((sport) => (
                    <Tooltip title={getSportLabel(sport, language)} key={sport}>
                      <span>
                        <SportIcon sport={sport} size={16} decorative />
                      </span>
                    </Tooltip>
                  ))}
                </span>
              ),
            },
            { title: tx('Chủ sân', 'Owner'), dataIndex: 'ownerName', width: 180 },
            {
              title: tx('Lượt đặt', 'Bookings'),
              dataIndex: 'bookings',
              align: 'right',
              width: 100,
              className: 'venue-number',
            },
            {
              title: tx('Doanh thu', 'Revenue'),
              className: 'venue-number',
              width: 180,
              dataIndex: 'revenue',
              align: 'right',
              render: (value: number) => formatCurrency(value),
            },
            {
              title: tx('Đánh giá', 'Rating'),
              className: 'venue-number',
              width: 120,
              dataIndex: 'avgRating',
              align: 'right',
              render: (value: number) => (
                <span className="venue-rating">
                  <StarFilled /> {value.toLocaleString(numberLocale, { maximumFractionDigits: 1 })}
                </span>
              ),
            },
          ]}
        />
      </Section>
      <RecentAuditLogsSection />
      <ConfirmAction
        open={!!action}
        title={tx(
          `${action?.decision === 'APPROVED' ? 'Duyệt' : 'Từ chối'} chủ sân ${action?.user.fullName ?? ''}?`,
          `${action?.decision === 'APPROVED' ? 'Approve' : 'Reject'} venue owner ${action?.user.fullName ?? ''}?`,
        )}
        confirmText={
          action?.decision === 'APPROVED'
            ? tx('Duyệt chủ sân', 'Approve venue owner')
            : tx('Từ chối', 'Reject')
        }
        danger={action?.decision === 'REJECTED'}
        loading={approvalState.isLoading}
        onCancel={() => setAction(null)}
        onConfirm={submitAction}
      >
        <p>{action?.user.email}</p>
        {action?.decision === 'REJECTED' && (
          <Input.TextArea
            aria-label={tx('Lý do từ chối', 'Rejection reason')}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            maxLength={300}
            showCount
            placeholder={tx('Lý do từ chối', 'Rejection reason')}
          />
        )}
        {actionError && <Alert type="error" title={actionError} />}
      </ConfirmAction>
    </>
  );
}
