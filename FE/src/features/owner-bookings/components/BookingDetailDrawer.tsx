import { Alert, App, Button, Drawer, Input, Modal, Skeleton } from 'antd';
import { useState } from 'react';
import { formatMinute, rejectBookingSchema, toVnParts, type BookingDetailDto } from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { formatCurrency, formatDate, formatDateTime } from '@/common/utils/format';
import { BookingStatusBadge } from '@/features/my-bookings';
import { PaymentStatusBadge } from '@/features/booking';
import {
  useCompleteBookingMutation,
  useConfirmBookingMutation,
  useConfirmSeriesMutation,
  useGetOwnerBookingQuery,
  useRejectBookingMutation,
} from '../api/ownerBookingsApi';
import styles from './BookingDetailDrawer.module.css';

interface BookingDetailDrawerProps {
  bookingId: string | null;
  onClose(): void;
}

export function BookingDetailDrawer({ bookingId, onClose }: BookingDetailDrawerProps) {
  const { tx } = useLanguage();
  return (
    <Drawer
      title={tx('Chi tiết đơn', 'Booking details')}
      size="min(520px, 100vw)"
      classNames={{ body: styles.drawerBody }}
      open={Boolean(bookingId)}
      onClose={onClose}
    >
      {bookingId && <BookingDetails key={bookingId} bookingId={bookingId} />}
    </Drawer>
  );
}

function BookingSummary({ detail }: { detail: BookingDetailDto }) {
  const { tx } = useLanguage();
  const { startAt, endAt } = detail;
  const start = toVnParts(new Date(startAt));
  const end = toVnParts(new Date(endAt));
  const sameDay = start.dateStr === end.dateStr;

  return (
    <>
      <dl className={`${styles.panel} ${styles.overview}`}>
        <div>
          <dt>{tx('Mã đơn', 'Booking code')}</dt>
          <dd className={styles.code}>{detail.code}</dd>
        </div>
        <div>
          <dt>{tx('Trạng thái', 'Status')}</dt>
          <dd><BookingStatusBadge status={detail.status} /></dd>
        </div>
      </dl>

      <section className={styles.panel} aria-label={tx('Lịch đặt sân', 'Booking schedule')}>
        <h3>{tx('Lịch đặt sân', 'Booking schedule')}</h3>
        <dl className={styles.fields}>
          <div><dt>{tx('Cụm sân', 'Venue')}</dt><dd>{detail.venue.name}</dd></div>
          <div><dt>{tx('Sân', 'Court')}</dt><dd>{detail.court.name}</dd></div>
        </dl>
        <dl className={`${styles.fields} ${styles.highlights}`}>
          <div>
            <dt>{tx('Thời gian', 'Time')}</dt>
            <dd className={styles.bookingTimes}>
              {sameDay ? (
                <>
                  <span>{formatDate(startAt)}</span>
                  <strong>
                    <time dateTime={startAt}>{formatMinute(start.minuteOfDay)}</time>
                    {' – '}
                    <time dateTime={endAt}>{formatMinute(end.minuteOfDay)}</time>
                  </strong>
                </>
              ) : (
                <>
                  <span>{tx('Từ', 'From')} <time dateTime={startAt}>{formatDateTime(startAt)}</time></span>
                  <span>{tx('Đến', 'To')} <time dateTime={endAt}>{formatDateTime(endAt)}</time></span>
                </>
              )}
            </dd>
          </div>
          <div className={styles.total}>
            <dt>{tx('Tổng tiền', 'Total')}</dt>
            <dd>{formatCurrency(detail.totalPrice)}</dd>
          </div>
        </dl>
        {detail.payment && (
          <dl className={styles.fields}>
            <div><dt>Thanh toán</dt><dd><PaymentStatusBadge status={detail.payment.status} /></dd></div>
            <div><dt>Nội dung chuyển khoản</dt><dd>{detail.payment.code}</dd></div>
          </dl>
        )}
      </section>

      <section className={styles.panel} aria-label={tx('Khách đặt sân', 'Customer')}>
        <h3>{tx('Khách đặt sân', 'Customer')}</h3>
        <dl className={styles.fields}>
          <div><dt>{tx('Họ và tên', 'Full name')}</dt><dd>{detail.customer.fullName}</dd></div>
          <div>
            <dt>{tx('Số điện thoại', 'Phone number')}</dt>
            <dd><a href={`tel:${detail.contactPhone}`}>{detail.contactPhone}</a></dd>
          </div>
        </dl>
      </section>

      {(detail.note || detail.cancelReason || detail.rejectReason) && (
        <section className={styles.panel} aria-label={tx('Ghi chú và lý do', 'Notes and reasons')}>
          <dl className={styles.notes}>
            {detail.note && <div><dt>{tx('Ghi chú', 'Note')}</dt><dd>{detail.note}</dd></div>}
            {detail.cancelReason && <div><dt>{tx('Lý do hủy', 'Cancellation reason')}</dt><dd>{detail.cancelReason}</dd></div>}
            {detail.rejectReason && <div><dt>{tx('Lý do từ chối', 'Rejection reason')}</dt><dd>{detail.rejectReason}</dd></div>}
          </dl>
        </section>
      )}
    </>
  );
}

function BookingDetails({ bookingId }: { bookingId: string }) {
  const { message } = App.useApp();
  const { language, tx } = useLanguage();
  const result = useGetOwnerBookingQuery(bookingId, { refetchOnMountOrArgChange: true });
  const [confirm, confirmState] = useConfirmBookingMutation();
  const [reject, rejectState] = useRejectBookingMutation();
  const [complete, completeState] = useCompleteBookingMutation();
  const [confirmSeries, seriesState] = useConfirmSeriesMutation();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const detail = result.currentData;
  const canConfirm = detail?.allowedActions.includes('CONFIRM');
  const canReject = detail?.allowedActions.includes('REJECT');
  const canComplete = detail?.allowedActions.includes('COMPLETE');
  const seriesId = detail?.recurringSeriesId;
  const busy = confirmState.isLoading || rejectState.isLoading || completeState.isLoading || seriesState.isLoading;
  const act = async (action: () => Promise<unknown>, success: string) => {
    setError(null);
    try {
      await action();
      message.success(success);
      setRejectOpen(false);
    } catch (cause) {
      setError(getErrorMessage(cause, language));
    }
  };
  const submitReject = () => {
    const parsed = rejectBookingSchema.safeParse({ reason });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const enMessage =
        issue?.code === 'too_big'
          ? 'Rejection reason must be at most 300 characters'
          : issue?.code === 'too_small'
            ? 'Rejection reason must be at least 3 characters'
            : 'Please enter a rejection reason';
      setError(language === 'en' ? enMessage : (issue?.message ?? 'Vui lòng nhập lý do từ chối'));
      return;
    }
    void act(
      () => reject({ id: bookingId, input: parsed.data }).unwrap(),
      tx('Đã từ chối đơn', 'Booking rejected'),
    );
  };
  return (
    <div className={styles.content}>
      {result.isLoading && <Skeleton active />}
      {result.isError && <Alert type="error" title={getErrorMessage(result.error, language)} />}
      {error && !rejectOpen && <Alert type="error" title={error} />}
      {detail && <BookingSummary detail={detail} />}
      {(canConfirm || canReject || canComplete) && (
        <div className={styles.actions}>
          {canConfirm && (
            <Button
              type="primary"
              loading={confirmState.isLoading}
              disabled={busy}
              onClick={() => void act(() => confirm(bookingId).unwrap(), tx('Đã xác nhận đơn', 'Booking confirmed'))}
            >
              {tx('Xác nhận', 'Confirm')}
            </Button>
          )}
          {canReject && (
            <Button
              danger
              disabled={busy}
              onClick={() => { setReason(''); setError(null); setRejectOpen(true); }}
            >
              {tx('Từ chối', 'Reject')}
            </Button>
          )}
          {canComplete && (
            <Button
              loading={completeState.isLoading}
              disabled={busy}
              onClick={() => void act(() => complete(bookingId).unwrap(), tx('Đã hoàn thành đơn', 'Booking completed'))}
            >
              {tx('Hoàn thành', 'Complete')}
            </Button>
          )}
          {seriesId && canConfirm && (
            <Button
              color="primary"
              variant="outlined"
              loading={seriesState.isLoading}
              disabled={busy}
              onClick={() =>
                void act(
                  () => confirmSeries(seriesId).unwrap(),
                  tx('Đã xác nhận các đơn còn chờ trong chuỗi', 'Confirmed pending bookings in the series'),
                )
              }
            >
              {tx('Xác nhận cả chuỗi', 'Confirm entire series')}
            </Button>
          )}
        </div>
      )}
      <Modal
        title={tx('Từ chối đơn', 'Reject booking')}
        open={rejectOpen}
        okText={tx('Xác nhận từ chối', 'Confirm rejection')}
        cancelText={tx('Đóng', 'Close')}
        confirmLoading={rejectState.isLoading}
        onCancel={() => setRejectOpen(false)}
        onOk={submitReject}
      >
        {error && <Alert type="error" title={error} />}
        <Input.TextArea
          aria-label={tx('Lý do từ chối', 'Rejection reason')}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={300}
          showCount
        />
      </Modal>
    </div>
  );
}
