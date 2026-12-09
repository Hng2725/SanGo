import { Alert, App, Button, Drawer, Input, Modal, Skeleton } from 'antd';
import { useState } from 'react';
import {
  formatMinute,
  markRefundCompletedSchema,
  rejectBookingSchema,
  toVnParts,
  type BookingDetailDto,
} from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { formatCurrency, formatDate, formatDateTime } from '@/common/utils/format';
import { BookingStatusBadge } from '@/features/my-bookings';
import { PaymentStatusBadge } from '@/features/booking';
import {
  useCancelOwnerBookingMutation,
  useCompleteBookingMutation,
  useConfirmBookingMutation,
  useConfirmSeriesMutation,
  useGetOwnerBookingQuery,
  useMarkNoShowBookingMutation,
  useMarkRefundCompletedMutation,
  useRejectBookingMutation,
  useRejectRecurringSeriesMutation,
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
  const hasRefund = Boolean(detail.refundStatus && detail.refundStatus !== 'NONE');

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
            <div>
              <dt>{tx('Thanh toán', 'Payment')}</dt>
              <dd><PaymentStatusBadge status={detail.payment.status} /></dd>
            </div>
            <div>
              <dt>{tx('Nội dung chuyển khoản', 'Transfer note')}</dt>
              <dd>{detail.payment.transferContent ?? detail.payment.code}</dd>
            </div>
          </dl>
        )}
      </section>

      {hasRefund && (
        <section className={styles.panel} aria-label={tx('Hoàn tiền', 'Refund')}>
          <h3>{tx('Hoàn tiền', 'Refund')}</h3>
          <dl className={styles.fields}>
            <div>
              <dt>{tx('Trạng thái hoàn tiền', 'Refund status')}</dt>
              <dd>
                {detail.refundStatus === 'COMPLETED'
                  ? tx('Đã hoàn tiền', 'Refund completed')
                  : tx('Chờ hoàn tiền', 'Refund pending')}
              </dd>
            </div>
            {detail.refundAmount !== undefined && (
              <div>
                <dt>{tx('Số tiền hoàn', 'Refund amount')}</dt>
                <dd>{formatCurrency(detail.refundAmount)}</dd>
              </div>
            )}
            {detail.refundedAt && (
              <div>
                <dt>{tx('Thời điểm hoàn tiền', 'Refunded at')}</dt>
                <dd>{formatDateTime(detail.refundedAt)}</dd>
              </div>
            )}
          </dl>
          {detail.refundNote && (
            <dl className={styles.notes}>
              <div>
                <dt>{tx('Ghi chú hoàn tiền', 'Refund note')}</dt>
                <dd>{detail.refundNote}</dd>
              </div>
            </dl>
          )}
        </section>
      )}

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
  const [cancelOwnerBooking, cancelState] = useCancelOwnerBookingMutation();
  const [markNoShow, noShowState] = useMarkNoShowBookingMutation();
  const [markRefundCompleted, refundState] = useMarkRefundCompletedMutation();
  const [confirmSeries, seriesState] = useConfirmSeriesMutation();
  const [rejectRecurringSeries, rejectSeriesState] = useRejectRecurringSeriesMutation();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectSeriesOpen, setRejectSeriesOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [seriesRejectReason, setSeriesRejectReason] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [refundNote, setRefundNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const detail = result.currentData;
  const canConfirm = detail?.allowedActions.includes('CONFIRM');
  const canReject = detail?.allowedActions.includes('REJECT');
  const canComplete = detail?.allowedActions.includes('COMPLETE');
  const canCancel = detail?.status === 'CONFIRMED' && detail.allowedActions.includes('CANCEL');
  const canNoShow = detail?.allowedActions.includes('NO_SHOW');
  const canMarkRefund = detail?.refundStatus === 'PENDING';
  const seriesId = detail?.recurringSeriesId;
  const canRejectSeries = Boolean(seriesId && (canReject || detail?.status === 'PENDING'));
  const busy =
    confirmState.isLoading ||
    rejectState.isLoading ||
    completeState.isLoading ||
    cancelState.isLoading ||
    noShowState.isLoading ||
    refundState.isLoading ||
    seriesState.isLoading ||
    rejectSeriesState.isLoading;
  const modalOpen = rejectOpen || rejectSeriesOpen || cancelOpen || refundOpen;

  const act = async (action: () => Promise<unknown>, success: string) => {
    setError(null);
    try {
      await action();
      message.success(success);
      setRejectOpen(false);
      setRejectSeriesOpen(false);
      setCancelOpen(false);
      setRefundOpen(false);
    } catch (cause) {
      setError(getErrorMessage(cause, language));
    }
  };

  const submitRejectSeries = async () => {
    if (!seriesId) return;
    const parsed = rejectBookingSchema.safeParse({ reason: seriesRejectReason });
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
    setError(null);
    try {
      const outcome = await rejectRecurringSeries({
        id: seriesId,
        reason: parsed.data.reason,
      }).unwrap();
      message.success(
        outcome.rejectedCount > 0
          ? tx(
              `Đã từ chối ${outcome.rejectedCount} đơn chờ xác nhận trong chuỗi`,
              `Rejected ${outcome.rejectedCount} pending bookings in the series`,
            )
          : tx(
              'Đã từ chối các đơn còn chờ trong chuỗi',
              'Rejected pending bookings in the series',
            ),
      );
      setRejectSeriesOpen(false);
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

  const submitCancel = () => {
    const trimmed = cancelReason.trim();
    if (trimmed.length < 3) {
      setError(
        tx(
          'Vui lòng nhập lý do hủy tối thiểu 3 ký tự',
          'Please enter a cancellation reason of at least 3 characters',
        ),
      );
      return;
    }
    if (trimmed.length > 300) {
      setError(
        tx(
          'Lý do hủy tối đa 300 ký tự',
          'Cancellation reason must be at most 300 characters',
        ),
      );
      return;
    }
    void act(
      () => cancelOwnerBooking({ id: bookingId, input: { reason: trimmed } }).unwrap(),
      tx('Đã hủy đơn', 'Booking cancelled'),
    );
  };

  const submitRefundCompleted = () => {
    const trimmed = refundNote.trim();
    const parsed = markRefundCompletedSchema.safeParse({
      refundNote: trimmed || undefined,
    });
    if (!parsed.success) {
      setError(
        tx(
          'Ghi chú hoàn tiền tối đa 300 ký tự',
          'Refund note must be at most 300 characters',
        ),
      );
      return;
    }
    void act(
      () => markRefundCompleted({ id: bookingId, input: parsed.data }).unwrap(),
      tx('Đã xác nhận hoàn tiền', 'Refund marked as completed'),
    );
  };

  return (
    <div className={styles.content}>
      {result.isLoading && <Skeleton active />}
      {result.isError && <Alert type="error" title={getErrorMessage(result.error, language)} />}
      {error && !modalOpen && <Alert type="error" title={error} />}
      {detail && <BookingSummary detail={detail} />}
      {(canConfirm || canReject || canComplete || canCancel || canNoShow || canMarkRefund || canRejectSeries) && (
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
          {canNoShow && (
            <Button
              loading={noShowState.isLoading}
              disabled={busy}
              onClick={() =>
                void act(
                  () => markNoShow(bookingId).unwrap(),
                  tx('Đã đánh dấu không đến sân', 'Marked as no-show'),
                )
              }
            >
              {tx('Không đến sân', 'Mark no-show')}
            </Button>
          )}
          {canCancel && (
            <Button
              danger
              disabled={busy}
              onClick={() => { setCancelReason(''); setError(null); setCancelOpen(true); }}
            >
              {tx('Hủy đơn', 'Cancel booking')}
            </Button>
          )}
          {canMarkRefund && (
            <Button
              type="primary"
              disabled={busy}
              onClick={() => { setRefundNote(''); setError(null); setRefundOpen(true); }}
            >
              {tx('Xác nhận đã hoàn tiền', 'Mark refund completed')}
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
          {seriesId && canRejectSeries && (
            <Button
              danger
              loading={rejectSeriesState.isLoading}
              disabled={busy}
              onClick={() => {
                setSeriesRejectReason('');
                setError(null);
                setRejectSeriesOpen(true);
              }}
            >
              {tx('Từ chối cả chuỗi', 'Reject series')}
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
      <Modal
        title={tx('Hủy đơn đã xác nhận', 'Cancel confirmed booking')}
        open={cancelOpen}
        okText={tx('Xác nhận hủy', 'Confirm cancellation')}
        cancelText={tx('Đóng', 'Close')}
        okButtonProps={{ danger: true }}
        confirmLoading={cancelState.isLoading}
        onCancel={() => setCancelOpen(false)}
        onOk={submitCancel}
      >
        {error && <Alert type="error" title={error} />}
        <Input.TextArea
          aria-label={tx('Lý do hủy đơn', 'Cancellation reason')}
          placeholder={tx('Nhập lý do hủy bắt buộc (tối thiểu 3 ký tự)', 'Enter mandatory cancellation reason (at least 3 characters)')}
          value={cancelReason}
          onChange={(event) => setCancelReason(event.target.value)}
          maxLength={300}
          showCount
        />
      </Modal>
      <Modal
        title={tx('Từ chối cả chuỗi', 'Reject series')}
        open={rejectSeriesOpen}
        okText={tx('Xác nhận từ chối cả chuỗi', 'Confirm series rejection')}
        cancelText={tx('Đóng', 'Close')}
        okButtonProps={{ danger: true }}
        confirmLoading={rejectSeriesState.isLoading}
        onCancel={() => setRejectSeriesOpen(false)}
        onOk={() => void submitRejectSeries()}
      >
        {error && <Alert type="error" title={error} />}
        <Input.TextArea
          aria-label={tx('Lý do từ chối cả chuỗi', 'Series rejection reason')}
          placeholder={tx(
            'Nhập lý do từ chối cả chuỗi (tối thiểu 3 ký tự)',
            'Enter series rejection reason (at least 3 characters)',
          )}
          value={seriesRejectReason}
          onChange={(event) => setSeriesRejectReason(event.target.value)}
          maxLength={300}
          showCount
        />
      </Modal>
      <Modal
        title={tx('Xác nhận đã hoàn tiền', 'Mark refund completed')}
        open={refundOpen}
        okText={tx('Xác nhận hoàn tiền', 'Confirm refund')}
        cancelText={tx('Đóng', 'Close')}
        confirmLoading={refundState.isLoading}
        onCancel={() => setRefundOpen(false)}
        onOk={submitRefundCompleted}
      >
        {error && <Alert type="error" title={error} />}
        <Input.TextArea
          aria-label={tx('Ghi chú hoàn tiền', 'Refund note')}
          placeholder={tx('Ghi chú hoàn tiền (không bắt buộc)', 'Refund note (optional)')}
          value={refundNote}
          onChange={(event) => setRefundNote(event.target.value)}
          maxLength={300}
          showCount
        />
      </Modal>
    </div>
  );
}
