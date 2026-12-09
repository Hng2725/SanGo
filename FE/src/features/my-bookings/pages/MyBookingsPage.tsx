import { Button, Card, Pagination, Segmented, Select, Skeleton, Space } from 'antd';
import { Link, useSearchParams } from 'react-router';
import { BOOKING_STATUSES, isBookingStatus, type BookingStatus, type MyBookingsQuery } from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { getBookingStatusLabel } from '@/common/i18n/labels';
import { EmptyState } from '@/components/feedback/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { formatCurrency, formatTimeRange } from '@/common/utils/format';
import { BookingStatusBadge } from '../components/BookingStatusBadge';
import { useGetMyBookingsQuery } from '../api/myBookingsApi';

type BookingTab = 'upcoming' | 'past' | 'cancelled';

function parseTab(value: string | null): BookingTab {
  return value === 'past' || value === 'cancelled' ? value : 'upcoming';
}

export default function MyBookingsPage() {
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Lịch sử đặt sân', 'Booking history'));
  const [params, setParams] = useSearchParams();
  const tab = parseTab(params.get('tab'));
  const rawStatus = params.get('status');
  const status = isBookingStatus(rawStatus) ? rawStatus : null;
  const page = Number(params.get('page') ?? '1');
  const query: MyBookingsQuery = {
    page: Number.isInteger(page) && page > 0 ? page : 1,
    pageSize: 10,
    upcoming: tab === 'upcoming' ? true : tab === 'past' ? false : undefined,
    status: status ?? undefined,
    statuses: tab === 'cancelled' && !status ? ['CANCELLED', 'REJECTED'] : undefined,
  };
  const bookings = useGetMyBookingsQuery(query);

  const updateParams = (updates: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    Object.entries(updates).forEach(([key, value]) => {
      if (value === undefined) next.delete(key);
      else next.set(key, value);
    });
    setParams(next);
  };

  return (
    <>
      <PageHeader
        title={tx('Lịch sử đặt sân', 'Booking history')}
        description={tx('Theo dõi các đơn đặt sân của bạn.', 'Track all of your court bookings.')}
      />
      <Section>
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Segmented
            value={tab}
            options={[
              { label: tx('Sắp tới', 'Upcoming'), value: 'upcoming' },
              { label: tx('Đã qua', 'Past'), value: 'past' },
              { label: tx('Đã hủy – từ chối', 'Cancelled – Rejected'), value: 'cancelled' },
            ]}
            onChange={(value) => updateParams({ tab: String(value), status: undefined, page: '1' })}
          />
          <Select<BookingStatus>
            allowClear
            placeholder={tx('Lọc theo trạng thái', 'Filter by status')}
            value={status ?? undefined}
            style={{ maxWidth: 240, width: '100%' }}
            options={BOOKING_STATUSES.map((value) => ({
              value,
              label:
                value === 'NO_SHOW'
                  ? tx('Không đến sân', 'No-show')
                  : getBookingStatusLabel(value, language),
            }))}
            onChange={(value) => updateParams({ status: value, page: '1' })}
          />
        </Space>
      </Section>
      {bookings.isLoading ? (
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Skeleton active />
          <Skeleton active />
        </Space>
      ) : bookings.isError ? (
        <EmptyState
          description={getErrorMessage(bookings.error, language)}
          action={<Button onClick={() => bookings.refetch()}>{tx('Thử lại', 'Retry')}</Button>}
        />
      ) : !bookings.data?.items.length ? (
        <EmptyState
          description={tx('Chưa có đơn đặt sân phù hợp.', 'No matching bookings found.')}
          action={
            <Link to="/venues" className="ant-btn ant-btn-primary">
              {tx('Tìm sân', 'Find a court')}
            </Link>
          }
        />
      ) : (
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          {bookings.data.items.map((booking) => (
            <Card key={booking.id} title={booking.code} extra={<BookingStatusBadge status={booking.status} />}>
              <Space orientation="vertical" size={4}>
                <strong>{booking.venue.name} · {booking.court.name}</strong>
                <span>{formatTimeRange(booking.startAt, booking.endAt)}</span>
                <span>{formatCurrency(booking.totalPrice)}</span>
                <Link to={`/me/bookings/${booking.id}`}>{tx('Xem chi tiết', 'View details')}</Link>
              </Space>
            </Card>
          ))}
          <Pagination current={bookings.data.page} pageSize={bookings.data.pageSize} total={bookings.data.total} onChange={(value) => updateParams({ page: String(value) })} />
        </Space>
      )}
    </>
  );
}
