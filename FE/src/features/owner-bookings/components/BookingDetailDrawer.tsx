import { Alert, App, Button, Drawer, Input, Modal, Skeleton } from 'antd';
import { useState } from 'react';
import { formatMinute, rejectBookingSchema, toVnParts, type BookingDetailDto } from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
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
  return (
    <Drawer
      title="Chi tiết đơn"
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
  const { startAt, endAt } = detail;
  const start = toVnParts(new Date(startAt));
  const end = toVnParts(new Date(endAt));
  const sameDay = start.dateStr === end.dateStr;

  return (
    <>
      <dl className={`${styles.panel} ${styles.overview}`}>
        <div>
          <dt>Mã đơn</dt>
          <dd className={styles.code}>{detail.code}</dd>
        </div>
        <div>
          <dt>Trạng thái</dt>
          <dd><BookingStatusBadge status={detail.status} /></dd>
        </div>
      </dl>

      <section className={styles.panel} aria-label="Lịch đặt sân">
        <h3>Lịch đặt sân</h3>
        <dl className={styles.fields}>
          <div><dt>Cụm sân</dt><dd>{detail.venue.name}</dd></div>
          <div><dt>Sân</dt><dd>{detail.court.name}</dd></div>
        </dl>
        <dl className={`${styles.fields} ${styles.highlights}`}>
          <div>
            <dt>Thời gian</dt>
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
                  <span>Từ <time dateTime={startAt}>{formatDateTime(startAt)}</time></span>
                  <span>Đến <time dateTime={endAt}>{formatDateTime(endAt)}</time></span>
                </>
              )}
            </dd>
          </div>
          <div className={styles.total}>
            <dt>Tổng tiền</dt>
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

      <section className={styles.panel} aria-label="Khách đặt sân">
        <h3>Khách đặt sân</h3>
        <dl className={styles.fields}>
          <div><dt>Họ và tên</dt><dd>{detail.customer.fullName}</dd></div>
          <div>
            <dt>Số điện thoại</dt>
            <dd><a href={`tel:${detail.contactPhone}`}>{detail.contactPhone}</a></dd>
          </div>
        </dl>
      </section>

      {(detail.note || detail.cancelReason || detail.rejectReason) && (
        <section className={styles.panel} aria-label="Ghi chú và lý do">
          <dl className={styles.notes}>
            {detail.note && <div><dt>Ghi chú</dt><dd>{detail.note}</dd></div>}
            {detail.cancelReason && <div><dt>Lý do hủy</dt><dd>{detail.cancelReason}</dd></div>}
            {detail.rejectReason && <div><dt>Lý do từ chối</dt><dd>{detail.rejectReason}</dd></div>}
          </dl>
        </section>
      )}
    </>
  );
}

function BookingDetails({ bookingId }: { bookingId: string }) {
  const { message } = App.useApp();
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
      setError(getErrorMessage(cause));
    }
  };
  const submitReject = () => {
    const parsed = rejectBookingSchema.safeParse({ reason });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Vui lòng nhập lý do từ chối'); return; }
    void act(() => reject({ id: bookingId, input: parsed.data }).unwrap(), 'Đã từ chối đơn');
  };
  return (
    <div className={styles.content}>
      {result.isLoading && <Skeleton active />}
      {result.isError && <Alert type="error" title={getErrorMessage(result.error)} />}
      {error && !rejectOpen && <Alert type="error" title={error} />}
      {detail && <BookingSummary detail={detail} />}
      {(canConfirm || canReject || canComplete) && (
        <div className={styles.actions}>
          {canConfirm && (
            <Button
              type="primary"
              loading={confirmState.isLoading}
              disabled={busy}
              onClick={() => void act(() => confirm(bookingId).unwrap(), 'Đã xác nhận đơn')}
            >
              Xác nhận
            </Button>
          )}
          {canReject && (
            <Button
              danger
              disabled={busy}
              onClick={() => { setReason(''); setError(null); setRejectOpen(true); }}
            >
              Từ chối
            </Button>
          )}
          {canComplete && (
            <Button
              loading={completeState.isLoading}
              disabled={busy}
              onClick={() => void act(() => complete(bookingId).unwrap(), 'Đã hoàn thành đơn')}
            >
              Hoàn thành
            </Button>
          )}
          {seriesId && canConfirm && (
            <Button
              loading={seriesState.isLoading}
              disabled={busy}
              onClick={() => void act(() => confirmSeries(seriesId).unwrap(), 'Đã xác nhận các đơn còn chờ trong chuỗi')}
            >
              Xác nhận cả chuỗi
            </Button>
          )}
        </div>
      )}
      <Modal title="Từ chối đơn" open={rejectOpen} okText="Xác nhận từ chối" cancelText="Đóng" confirmLoading={rejectState.isLoading} onCancel={() => setRejectOpen(false)} onOk={submitReject}>
        {error && <Alert type="error" title={error} />}
        <Input.TextArea aria-label="Lý do từ chối" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300} showCount />
      </Modal>
    </div>
  );
}
