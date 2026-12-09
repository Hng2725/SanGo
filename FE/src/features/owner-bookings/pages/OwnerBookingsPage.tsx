import {
  Alert,
  App,
  Button,
  DatePicker,
  Input,
  Modal,
  Pagination,
  Select,
  Skeleton,
  Tabs,
} from 'antd';
import { ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import dayjs from 'dayjs';
import {
  BOOKING_STATUSES,
  isBookingStatus,
  rejectBookingSchema,
  type OwnerBookingsQuery,
} from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDebounce } from '@/common/hooks/useDebounce';
import { useMediaQuery } from '@/common/hooks/useMediaQuery';
import { getBookingStatusLabel } from '@/common/i18n/labels';
import { useGetOwnerVenueQuery, useListOwnerVenuesQuery } from '@/features/owner-venues';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { EmptyState } from '@/components/feedback/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { OwnerBookingsList } from '../components/OwnerBookingsList';
import { BookingDetailDrawer } from '../components/BookingDetailDrawer';
import {
  useCompleteBookingMutation,
  useConfirmBookingMutation,
  useConfirmSeriesMutation,
  useGetOwnerBookingsPageQuery,
  useRejectBookingMutation,
  useRejectRecurringSeriesMutation,
} from '../api/ownerBookingsApi';
import '../components/OwnerBookingsList.css';

export default function OwnerBookingsPage() {
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Đơn đặt sân', 'Bookings'));
  const { message } = App.useApp();
  const [params, setParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');
  const [rejectSeriesId, setRejectSeriesId] = useState<string | null>(null);
  const [rejectSeriesReason, setRejectSeriesReason] = useState('');
  const [rejectSeriesError, setRejectSeriesError] = useState('');
  const mobile = useMediaQuery('(max-width: 991px)');
  const venues = useListOwnerVenuesQuery();
  const venueId = params.get('venueId') ?? undefined;
  const venue = useGetOwnerVenueQuery(venueId ?? '', { skip: !venueId });
  const q = useDebounce(params.get('q') ?? '', 400);
  const statusParam = params.get('status');
  const status = isBookingStatus(statusParam) ? statusParam : undefined;
  const requestedPage = Number(params.get('page') ?? '1');
  const query: OwnerBookingsQuery = {
    page: Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1,
    pageSize: 20,
    q: q || undefined,
    status,
    venueId,
    courtId: params.get('courtId') ?? undefined,
    from: params.get('from') ?? undefined,
    to: params.get('to') ?? undefined,
  };
  const bookings = useGetOwnerBookingsPageQuery(query);
  const [confirm] = useConfirmBookingMutation();
  const [complete] = useCompleteBookingMutation();
  const [reject, rejectState] = useRejectBookingMutation();
  const [confirmSeries] = useConfirmSeriesMutation();
  const [rejectRecurringSeries, rejectSeriesState] = useRejectRecurringSeriesMutation();
  const update = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!('page' in patch)) next.set('page', '1');
    setParams(next);
  };
  const run = async (action: () => Promise<unknown>, success: string) => {
    try {
      await action();
      void message.success(success);
    } catch (error) {
      void message.error(getErrorMessage(error, language));
    }
  };
  const openReject = (id: string) => {
    setRejectId(id);
    setRejectReason('');
    setRejectError('');
  };
  const submitReject = async () => {
    if (!rejectId) return;
    const parsed = rejectBookingSchema.safeParse({ reason: rejectReason });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const enMessage =
        issue?.code === 'too_big'
          ? 'Rejection reason must be at most 300 characters'
          : issue?.code === 'too_small'
            ? 'Rejection reason must be at least 3 characters'
            : 'Please enter a rejection reason';
      setRejectError(language === 'en' ? enMessage : issue.message);
      return;
    }
    setRejectError('');
    try {
      await reject({ id: rejectId, input: parsed.data }).unwrap();
      void message.success(tx('Đã từ chối đơn', 'Booking rejected'));
      setRejectId(null);
    } catch (error) {
      setRejectError(getErrorMessage(error, language));
    }
  };
  const openRejectSeries = (id: string) => {
    setRejectSeriesId(id);
    setRejectSeriesReason('');
    setRejectSeriesError('');
  };
  const submitRejectSeries = async () => {
    if (!rejectSeriesId) return;
    const parsed = rejectBookingSchema.safeParse({ reason: rejectSeriesReason });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const enMessage =
        issue?.code === 'too_big'
          ? 'Rejection reason must be at most 300 characters'
          : issue?.code === 'too_small'
            ? 'Rejection reason must be at least 3 characters'
            : 'Please enter a rejection reason';
      setRejectSeriesError(language === 'en' ? enMessage : issue.message);
      return;
    }
    setRejectSeriesError('');
    try {
      const result = await rejectRecurringSeries({
        id: rejectSeriesId,
        reason: parsed.data.reason,
      }).unwrap();
      if (result.rejectedCount > 0) {
        void message.success(
          tx(
            `Đã từ chối ${result.rejectedCount} buổi chờ xác nhận trong chuỗi`,
            `Rejected ${result.rejectedCount} pending sessions in the series`,
          ),
        );
      } else {
        void message.info(
          tx(
            'Không còn buổi nào đang chờ để từ chối trong chuỗi',
            'No pending sessions remain to reject in this series',
          ),
        );
      }
      setRejectSeriesId(null);
    } catch (error) {
      setRejectSeriesError(getErrorMessage(error, language));
    }
  };
  const data = bookings.data;
  const from = params.get('from');
  const to = params.get('to');

  return (
    <div className="owner-bookings-page">
      <PageHeader
        title={tx('Đơn đặt sân', 'Bookings')}
        description={tx(
          'Theo dõi và xử lý các đơn thuộc sân của bạn.',
          'Track and manage bookings across your venues.',
        )}
        extra={
          <Button
            icon={<ReloadOutlined />}
            loading={bookings.isFetching}
            onClick={() => void bookings.refetch()}
          >
            {tx('Làm mới', 'Refresh')}
          </Button>
        }
      />
      <Tabs
        className="users-tabs"
        activeKey={status ?? 'ALL'}
        onChange={(value) => update({ status: value === 'ALL' ? undefined : value })}
        items={[
          { key: 'ALL', label: tx('Tất cả', 'All') },
          ...BOOKING_STATUSES.map((value) => ({
            key: value,
            label:
              value === 'NO_SHOW'
                ? tx('Không đến sân', 'No-show')
                : getBookingStatusLabel(value, language),
          })),
        ]}
      />
      <div className="owner-bookings-toolbar" role="search" aria-label={tx('Lọc đơn đặt sân', 'Filter bookings')}>
        <Input
          allowClear
          prefix={<SearchOutlined />}
          aria-label={tx('Tìm đơn đặt sân', 'Search bookings')}
          placeholder={tx('Tìm mã đơn, tên hoặc số điện thoại', 'Search booking code, name, or phone')}
          maxLength={100}
          value={params.get('q') ?? ''}
          onChange={(event) => update({ q: event.target.value || undefined })}
        />
        <Select
          allowClear
          aria-label={tx('Cụm sân', 'Venue')}
          placeholder={tx('Tất cả cụm sân', 'All venues')}
          loading={venues.isLoading}
          value={venueId}
          options={venues.data?.map((item) => ({ value: item.id, label: item.name }))}
          onChange={(value) => update({ venueId: value, courtId: undefined })}
        />
        <Select
          allowClear
          aria-label={tx('Sân con', 'Court')}
          placeholder={venueId ? tx('Tất cả sân con', 'All courts') : tx('Chọn cụm sân trước', 'Select a venue first')}
          disabled={!venueId || venue.isFetching || !venue.currentData}
          loading={venue.isFetching}
          value={params.get('courtId') ?? undefined}
          options={venue.currentData?.courts.map((item) => ({ value: item.id, label: item.name }))}
          onChange={(value) => update({ courtId: value })}
        />
        <DatePicker.RangePicker
          value={[
            from && dayjs(from).isValid() ? dayjs(from) : null,
            to && dayjs(to).isValid() ? dayjs(to) : null,
          ]}
          placeholder={[tx('Từ ngày', 'Start date'), tx('Đến ngày', 'End date')]}
          onChange={(_, dateStrings) =>
            update({ from: dateStrings[0] || undefined, to: dateStrings[1] || undefined })
          }
        />
      </div>
      {bookings.isLoading && !data ? (
        <Skeleton active />
      ) : bookings.isError ? (
        <Alert
          type="error"
          showIcon
          title={getErrorMessage(bookings.error, language)}
          action={<Button onClick={() => void bookings.refetch()}>{tx('Thử lại', 'Retry')}</Button>}
        />
      ) : (
        data && (
          <>
            {data.items.length ? (
              <OwnerBookingsList
                items={data.items}
                loading={bookings.isFetching}
                highlightId={params.get('highlight') ?? undefined}
                hasNextPage={false}
                onLoadMore={() => undefined}
                onSelect={setSelectedId}
                onConfirm={(id) =>
                  void run(() => confirm(id).unwrap(), tx('Đã xác nhận đơn', 'Booking confirmed'))
                }
                onComplete={(id) =>
                  void run(() => complete(id).unwrap(), tx('Đã hoàn thành đơn', 'Booking completed'))
                }
                onReject={openReject}
                onRejectSeries={openRejectSeries}
                onConfirmSeries={(id) => {
                  void (async () => {
                    try {
                      const result = await confirmSeries(id).unwrap();
                      if (result.confirmedCount > 0) {
                        void message.success(
                          tx(
                            `Đã xác nhận ${result.confirmedCount} buổi trong chuỗi`,
                            `Confirmed ${result.confirmedCount} sessions in the series`,
                          ),
                        );
                      } else {
                        void message.info(
                          tx(
                            'Không còn buổi nào có thể xác nhận trong chuỗi',
                            'No sessions in this series can be confirmed',
                          ),
                        );
                      }
                    } catch (error) {
                      void message.error(getErrorMessage(error, language));
                    }
                  })();
                }}
              />
            ) : (
              <EmptyState description={tx('Chưa có đơn đặt sân phù hợp.', 'No matching bookings found.')} />
            )}
            {data.total > 0 && (
              <div className="owner-bookings-pagination">
                <span>
                  {tx(
                    `Hiển thị ${(data.page - 1) * query.pageSize + 1}–${Math.min(data.page * query.pageSize, data.total)} trong ${data.total} mục`,
                    `Showing ${(data.page - 1) * query.pageSize + 1}–${Math.min(data.page * query.pageSize, data.total)} of ${data.total} bookings`,
                  )}
                </span>
                <Pagination
                  current={data.page}
                  pageSize={query.pageSize}
                  total={data.total}
                  simple={mobile}
                  showSizeChanger={false}
                  onChange={(page) => update({ page: String(page) })}
                />
              </div>
            )}
          </>
        )
      )}
      <BookingDetailDrawer bookingId={selectedId} onClose={() => setSelectedId(null)} />
      <Modal
        title={tx('Từ chối đơn', 'Reject booking')}
        open={Boolean(rejectId)}
        confirmLoading={rejectState.isLoading}
        okText={tx('Từ chối', 'Reject')}
        cancelText={tx('Đóng', 'Close')}
        onCancel={() => setRejectId(null)}
        onOk={() => void submitReject()}
        destroyOnHidden
      >
        {rejectError && <Alert type="error" showIcon title={rejectError} />}
        <Input.TextArea
          aria-label={tx('Lý do từ chối', 'Rejection reason')}
          value={rejectReason}
          onChange={(event) => setRejectReason(event.target.value)}
          maxLength={300}
          showCount
          placeholder={tx('Lý do từ chối, tối thiểu 3 ký tự', 'Rejection reason, at least 3 characters')}
        />
      </Modal>
      <Modal
        title={tx('Từ chối cả chuỗi', 'Reject series')}
        open={Boolean(rejectSeriesId)}
        confirmLoading={rejectSeriesState.isLoading}
        okText={tx('Từ chối cả chuỗi', 'Reject series')}
        cancelText={tx('Đóng', 'Close')}
        okButtonProps={{ danger: true }}
        onCancel={() => setRejectSeriesId(null)}
        onOk={() => void submitRejectSeries()}
        destroyOnHidden
      >
        {rejectSeriesError && <Alert type="error" showIcon title={rejectSeriesError} />}
        <Input.TextArea
          aria-label={tx('Lý do từ chối cả chuỗi', 'Series rejection reason')}
          value={rejectSeriesReason}
          onChange={(event) => setRejectSeriesReason(event.target.value)}
          maxLength={300}
          showCount
          placeholder={tx(
            'Lý do từ chối cả chuỗi, tối thiểu 3 ký tự',
            'Series rejection reason, at least 3 characters',
          )}
        />
      </Modal>
    </div>
  );
}
