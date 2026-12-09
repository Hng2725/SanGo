import { Avatar, Button, Dropdown, Modal, Table, type MenuProps, type TableProps } from 'antd';
import { MoreOutlined } from '@ant-design/icons';
import { useState } from 'react';
import {
  formatMinute,
  toVnParts,
  type BookingListItemDto,
  type OwnerBookingGroupDto,
} from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useMediaQuery } from '@/common/hooks/useMediaQuery';
import { formatCurrency, formatDate } from '@/common/utils/format';
import { EmptyState } from '@/components/feedback/EmptyState';
import { BookingStatusBadge } from '@/features/my-bookings';
import './OwnerBookingsList.css';

interface OwnerBookingsListProps {
  items: OwnerBookingGroupDto[];
  hasNextPage: boolean;
  onLoadMore(): void;
  onSelect(id: string): void;
  onConfirm(id: string): void;
  onComplete(id: string): void;
  onReject(id: string): void;
  onConfirmSeries(id: string): void;
  onRejectSeries?(id: string): void;
  highlightId?: string;
  loading?: boolean;
}

function bookingTime(booking: BookingListItemDto): string {
  const start = toVnParts(new Date(booking.startAt));
  const end = toVnParts(new Date(booking.endAt));
  return `${formatDate(booking.startAt)} ${formatMinute(start.minuteOfDay)} – ${formatMinute(end.minuteOfDay + (start.dateStr === end.dateStr ? 0 : 1440))}`;
}

export function OwnerBookingsList({
  items,
  onSelect,
  onConfirm,
  onComplete,
  onReject,
  onConfirmSeries,
  onRejectSeries,
  highlightId,
  loading,
}: OwnerBookingsListProps) {
  const { tx } = useLanguage();
  const mobile = useMediaQuery('(max-width: 991px)');
  const [openSeriesId, setOpenSeriesId] = useState<string | null>(null);
  const selectedSeries = items.find((item) => item.recurringSeriesId === openSeriesId);
  const showDetails = (booking: OwnerBookingGroupDto) => {
    if (booking.seriesBookings && booking.recurringSeriesId)
      setOpenSeriesId(booking.recurringSeriesId);
    else onSelect(booking.id);
  };
  const groupPending = (booking: OwnerBookingGroupDto) =>
    booking.seriesBookings?.some((item) => item.allowedActions.includes('CONFIRM')) ?? false;
  const groupRejectable = (booking: OwnerBookingGroupDto) =>
    booking.seriesBookings?.some(
      (item) => item.status === 'PENDING' || item.allowedActions.includes('REJECT'),
    ) ?? false;
  const actionsFor = (booking: OwnerBookingGroupDto): MenuProps['items'] => [
    { key: 'details', label: tx('Chi tiết', 'Details'), onClick: () => showDetails(booking) },
    ...(booking.seriesBookings
      ? []
      : [
          ...(booking.allowedActions.includes('CONFIRM')
            ? [{ key: 'confirm', label: tx('Xác nhận', 'Confirm'), onClick: () => onConfirm(booking.id) }]
            : []),
          ...(booking.recurringSeriesId && booking.allowedActions.includes('CONFIRM')
            ? [
                {
                  key: 'series',
                  label: tx('Xác nhận cả chuỗi', 'Confirm entire series'),
                  onClick: () => {
                    if (booking.recurringSeriesId) onConfirmSeries(booking.recurringSeriesId);
                  },
                },
              ]
            : []),
          ...(onRejectSeries &&
          booking.recurringSeriesId &&
          (booking.status === 'PENDING' || booking.allowedActions.includes('REJECT'))
            ? [
                {
                  key: 'reject-series',
                  label: tx('Từ chối cả chuỗi', 'Reject series'),
                  danger: true,
                  onClick: () => {
                    if (booking.recurringSeriesId) onRejectSeries(booking.recurringSeriesId);
                  },
                },
              ]
            : []),
          ...(booking.allowedActions.includes('REJECT')
            ? [
                {
                  key: 'reject',
                  label: tx('Từ chối', 'Reject'),
                  danger: true,
                  onClick: () => onReject(booking.id),
                },
              ]
            : []),
          ...(booking.allowedActions.includes('COMPLETE')
            ? [{ key: 'complete', label: tx('Hoàn thành', 'Complete'), onClick: () => onComplete(booking.id) }]
            : []),
        ]),
    ...(booking.seriesBookings && booking.recurringSeriesId && groupPending(booking)
      ? [
          {
            key: 'series',
            label: tx('Xác nhận cả chuỗi', 'Confirm entire series'),
            onClick: () => {
              if (booking.recurringSeriesId) onConfirmSeries(booking.recurringSeriesId);
            },
          },
        ]
      : []),
    ...(onRejectSeries &&
    booking.seriesBookings &&
    booking.recurringSeriesId &&
    groupRejectable(booking)
      ? [
          {
            key: 'reject-series',
            label: tx('Từ chối cả chuỗi', 'Reject series'),
            danger: true,
            onClick: () => {
              if (booking.recurringSeriesId) onRejectSeries(booking.recurringSeriesId);
            },
          },
        ]
      : []),
  ];
  const code = (booking: OwnerBookingGroupDto) => (
    <button className="owner-booking-code" type="button" onClick={() => showDetails(booking)}>
      {booking.code}
    </button>
  );
  const status = (booking: OwnerBookingGroupDto) => (
    <div className="owner-booking-status">
      {booking.seriesBookings ? (
        <span>
          {tx(
            `${booking.seriesBookings.filter((item) => item.status === 'PENDING').length} chờ xác nhận / ${booking.seriesBookings.length} buổi`,
            `${booking.seriesBookings.filter((item) => item.status === 'PENDING').length} pending / ${booking.seriesBookings.length} sessions`,
          )}
        </span>
      ) : (
        <BookingStatusBadge status={booking.status} />
      )}
      {booking.recurringSeriesId && (
        <span className="booking-recurring-badge">{tx('Cố định', 'Recurring')}</span>
      )}
    </div>
  );
  const customer = (booking: BookingListItemDto) => (
    <div className="user-cell owner-booking-customer">
      <Avatar size={34} className="role-avatar role-avatar-customer">
        {booking.customer.fullName.trim().slice(0, 1)}
      </Avatar>
      <div>
        <strong>{booking.customer.fullName}</strong>
        <small>{booking.customer.phone ?? booking.contactPhone}</small>
      </div>
    </div>
  );
  const court = (booking: OwnerBookingGroupDto) => (
    <div className="owner-booking-court">
      <strong>{booking.court.name}</strong>
      <small>{booking.venue.name}</small>
      <small className="num">
        {booking.seriesBookings && booking.seriesBookings.length > 0
          ? tx(
              `${formatDate(booking.seriesBookings[0].startAt)} – ${formatDate(booking.seriesBookings[booking.seriesBookings.length - 1].startAt)} · ${booking.seriesBookings.length} buổi`,
              `${formatDate(booking.seriesBookings[0].startAt)} – ${formatDate(booking.seriesBookings[booking.seriesBookings.length - 1].startAt)} · ${booking.seriesBookings.length} ${booking.seriesBookings.length === 1 ? 'session' : 'sessions'}`,
            )
          : bookingTime(booking)}
      </small>
    </div>
  );
  const columns: TableProps<OwnerBookingGroupDto>['columns'] = [
    { title: tx('Mã đơn', 'Booking code'), key: 'code', width: 158, render: (_, booking) => code(booking) },
    { title: tx('Khách hàng', 'Customer'), key: 'customer', width: 195, render: (_, booking) => customer(booking) },
    { title: tx('Sân và thời gian', 'Court & time'), key: 'court', width: 250, render: (_, booking) => court(booking) },
    {
      title: tx('Giá trị', 'Amount'),
      key: 'price',
      width: 120,
      align: 'right',
      render: (_, booking) => (
        <span
          className="num owner-booking-price"
          title={
            booking.seriesBookings && booking.seriesBookings.length > 0
              ? tx(
                  'Tổng giá trị các buổi, kể cả buổi đã hủy hoặc từ chối',
                  'Total value of all sessions, including cancelled or rejected ones',
                )
              : undefined
          }
        >
          {formatCurrency(
            booking.seriesBookings
              ? booking.seriesBookings.reduce((sum, item) => sum + item.totalPrice, 0)
              : booking.totalPrice,
          )}
        </span>
      ),
    },
    { title: tx('Trạng thái', 'Status'), key: 'status', width: 150, render: (_, booking) => status(booking) },
    {
      title: tx('Thao tác', 'Actions'),
      key: 'actions',
      width: 220,
      align: 'right',
      render: (_, booking) => (
        <div className="owner-booking-actions">
          <Button size="small" onClick={() => showDetails(booking)}>
            {tx('Chi tiết', 'Details')}
          </Button>
          {!booking.seriesBookings && booking.allowedActions.includes('CONFIRM') && (
            <Button size="small" type="primary" onClick={() => onConfirm(booking.id)}>
              {tx('Xác nhận', 'Confirm')}
            </Button>
          )}
          {!booking.seriesBookings && booking.allowedActions.includes('REJECT') && (
            <Button size="small" danger onClick={() => onReject(booking.id)}>
              {tx('Từ chối', 'Reject')}
            </Button>
          )}
          {!booking.seriesBookings && booking.allowedActions.includes('COMPLETE') && (
            <Button size="small" onClick={() => onComplete(booking.id)}>
              {tx('Hoàn thành', 'Complete')}
            </Button>
          )}
          {booking.recurringSeriesId &&
            (booking.seriesBookings
              ? groupPending(booking)
              : booking.allowedActions.includes('CONFIRM')) && (
              <Button
                size="small"
                type={booking.seriesBookings ? 'primary' : 'default'}
                color="primary"
                variant={booking.seriesBookings ? 'solid' : 'outlined'}
                onClick={() => {
                  if (booking.recurringSeriesId) onConfirmSeries(booking.recurringSeriesId);
                }}
              >
                {tx('Xác nhận cả chuỗi', 'Confirm entire series')}
              </Button>
            )}
          {onRejectSeries &&
            booking.recurringSeriesId &&
            (booking.seriesBookings
              ? groupRejectable(booking)
              : booking.status === 'PENDING' || booking.allowedActions.includes('REJECT')) && (
              <Button
                size="small"
                danger
                onClick={() => {
                  if (booking.recurringSeriesId) onRejectSeries(booking.recurringSeriesId);
                }}
              >
                {tx('Từ chối cả chuỗi', 'Reject series')}
              </Button>
            )}
        </div>
      ),
    },
  ];

  if (!items.length) {
    return <EmptyState description={tx('Chưa có đơn đặt sân phù hợp.', 'No matching bookings found.')} />;
  }
  const seriesDialog = (
    <Modal
      title={tx('Chi tiết lịch cố định', 'Recurring booking details')}
      open={Boolean(openSeriesId)}
      onCancel={() => setOpenSeriesId(null)}
      footer={
        <>
          {onRejectSeries &&
            selectedSeries?.recurringSeriesId &&
            groupRejectable(selectedSeries) && (
              <Button
                danger
                onClick={() => {
                  const targetSeriesId = selectedSeries.recurringSeriesId;
                  setOpenSeriesId(null);
                  if (targetSeriesId) onRejectSeries(targetSeriesId);
                }}
              >
                {tx('Từ chối cả chuỗi', 'Reject series')}
              </Button>
            )}
          <Button onClick={() => setOpenSeriesId(null)}>{tx('Đóng', 'Close')}</Button>
        </>
      }
    >
      <p>{tx('Hiển thị tất cả buổi trong chuỗi, kể cả những buổi không khớp bộ lọc hiện tại.', 'All sessions in the series are shown, including sessions outside the current filters.')}</p>
      {selectedSeries?.seriesBookings?.map((item) => (
        <div key={item.id} className="owner-series-booking">
          <div>
            <strong>{item.code}</strong>
            <div>{bookingTime(item)}</div>
            <div>{formatCurrency(item.totalPrice)}</div>
          </div>
          <BookingStatusBadge status={item.status} />
          <Button
            size="small"
            onClick={() => {
              setOpenSeriesId(null);
              onSelect(item.id);
            }}
          >
            {tx('Chi tiết đơn', 'Booking details')}
          </Button>
        </div>
      ))}
    </Modal>
  );
  if (mobile)
    return (
      <>
        <ul
          className="owner-bookings-mobile"
          aria-label={tx('Danh sách đơn đặt sân', 'Bookings list')}
          aria-busy={loading}
        >
          {items.map((booking) => (
            <li
              className={
                highlightId === booking.id ||
                booking.seriesBookings?.some((item) => item.id === highlightId)
                  ? 'is-highlighted'
                  : ''
              }
              key={booking.id}
              data-testid={`owner-booking-${booking.id}`}
            >
              <div className="owner-booking-mobile-heading">
                {code(booking)}
                <Dropdown trigger={['click']} menu={{ items: actionsFor(booking) }}>
                  <Button
                    type="text"
                    icon={<MoreOutlined />}
                    aria-label={tx(`Thao tác đơn ${booking.code}`, `Actions for booking ${booking.code}`)}
                  />
                </Dropdown>
              </div>
              {status(booking)}
              <div className="owner-booking-mobile-body">
                {customer(booking)}
                {court(booking)}
              </div>
              <div className="owner-booking-mobile-total">
                <span>{tx('Giá trị', 'Amount')}</span>
                <span className="num">
                  {formatCurrency(
                    booking.seriesBookings
                      ? booking.seriesBookings.reduce((sum, item) => sum + item.totalPrice, 0)
                      : booking.totalPrice,
                  )}
                </span>
              </div>
            </li>
          ))}
        </ul>
        {seriesDialog}
      </>
    );
  return (
    <>
      <Table<OwnerBookingGroupDto>
        className="users-table owner-bookings-table"
        rowKey="id"
        size="middle"
        columns={columns}
        dataSource={items}
        pagination={false}
        loading={loading}
        scroll={{ x: 1093 }}
        rowClassName={(booking) =>
          highlightId === booking.id ||
          booking.seriesBookings?.some((item) => item.id === highlightId)
            ? 'is-highlighted'
            : booking.status === 'PENDING'
              ? 'pending-user-row'
              : ''
        }
        onRow={(booking) => ({
          'aria-label': tx(`Đơn ${booking.code}`, `Booking ${booking.code}`),
          'data-testid': `owner-booking-${booking.id}`,
        })}
      />
      {seriesDialog}
    </>
  );
}
