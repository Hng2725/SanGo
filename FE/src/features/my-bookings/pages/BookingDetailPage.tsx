import { ArrowLeftOutlined } from '@ant-design/icons';
<<<<<<< HEAD
import { Alert, App, Button, Input, Modal, Skeleton, Timeline, Tooltip } from 'antd';
import {
  BOOKING_STATUS_LABELS,
  COMPLAINT_STATUS_LABELS,
  canAppealComplaint,
  formatMinute,
  toVnParts,
} from '@sango/shared';
=======
import { Alert, App, Button, Input, Modal, Skeleton, Timeline } from 'antd';
import { formatMinute, toVnParts } from '@sango/shared';
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { getBookingStatusLabel } from '@/common/i18n/labels';
import { formatCurrency, formatDate, formatDateTime } from '@/common/utils/format';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import { BookingStatusBadge } from '../components/BookingStatusBadge';
import { useCancelBookingMutation, useGetBookingQuery } from '../api/myBookingsApi';
import { RatingStars, ReviewForm } from '@/features/reviews';
import { ComplaintForm } from '@/features/complaints';
import {
  useAppealComplaintMutation,
  useSupplementComplaintMutation,
} from '@/features/complaints/api/complaintsApi';
import styles from './BookingDetailPage.module.css';

function BookingTimeRange({ startAt, endAt }: { startAt: string; endAt: string }) {
  const { tx } = useLanguage();
  const start = toVnParts(new Date(startAt));
  const end = toVnParts(new Date(endAt));

  if (start.dateStr !== end.dateStr) {
    return (
      <span className={styles.timeRange}>
<<<<<<< HEAD
        <span>
          Từ <time dateTime={startAt}>{formatDateTime(startAt)}</time>
        </span>
        <span>
          Đến <time dateTime={endAt}>{formatDateTime(endAt)}</time>
        </span>
=======
        <span>{tx('Từ', 'From')} <time dateTime={startAt}>{formatDateTime(startAt)}</time></span>
        <span>{tx('Đến', 'To')} <time dateTime={endAt}>{formatDateTime(endAt)}</time></span>
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
      </span>
    );
  }

  return (
    <span className={styles.timeRange}>
      <span className={styles.secondary}>{formatDate(startAt)}</span>
      <strong>
        <time dateTime={startAt}>{formatMinute(start.minuteOfDay)}</time>
        {' – '}
        <time dateTime={endAt}>{formatMinute(end.minuteOfDay)}</time>
      </strong>
    </span>
  );
}

export default function BookingDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const { language, tx } = useLanguage();
  const [reason, setReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [complaintOpen, setComplaintOpen] = useState(false);
  const [complaintText, setComplaintText] = useState('');
  const [appeal] = useAppealComplaintMutation();
  const [supplement] = useSupplementComplaintMutation();
  const booking = useGetBookingQuery(id, { skip: !id });
  const [cancel, cancelState] = useCancelBookingMutation();
  useDocumentTitle(
    booking.data
      ? tx(`Đơn ${booking.data.code}`, `Booking ${booking.data.code}`)
      : tx('Chi tiết đơn', 'Booking details'),
  );

  if (booking.isLoading) return <Skeleton active />;
<<<<<<< HEAD
  if (booking.isError || !booking.data)
    return <Alert type="error" title={getErrorMessage(booking.error)} />;
=======
  if (booking.isError || !booking.data) {
    return <Alert type="error" title={getErrorMessage(booking.error, language)} />;
  }
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
  const detail = booking.data;
  const canCancel = detail.allowedActions.includes('CANCEL');
  const canReview = detail.allowedActions.includes('REVIEW');
  const canComplain =
    detail.complaintEligibility?.allowed ?? detail.allowedActions.includes('COMPLAIN');
  const complaint = detail.activeComplaint;

  const submitCancel = async () => {
    try {
      setCancelError(null);
      await cancel({ id, input: { reason: reason.trim() || undefined } }).unwrap();
      setCancelOpen(false);
      message.success(tx('Đã hủy đơn', 'Booking cancelled'));
      navigate(`/me/bookings/${id}`);
    } catch (error) {
      // The mutation error is rendered inside the dialog.
      setCancelError(getErrorMessage(error, language));
    }
  };

  return (
    <>
      <Link className={styles.backLink} to="/me/bookings" viewTransition>
        <ArrowLeftOutlined aria-hidden="true" /> {tx('Quay lại danh sách', 'Back to bookings')}
      </Link>
      <PageHeader
<<<<<<< HEAD
        title={`Đơn ${detail.code}`}
        extra={
          <div className={styles.status}>
            <BookingStatusBadge status={detail.status} />
          </div>
        }
=======
        title={tx(`Đơn ${detail.code}`, `Booking ${detail.code}`)}
        extra={<div className={styles.status}><BookingStatusBadge status={detail.status} /></div>}
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
      />
      <div className={styles.details}>
        <Section title={tx('Lịch đặt sân', 'Booking schedule')}>
          <dl className={styles.summary}>
            <div>
              <dt>{tx('Cụm sân', 'Venue')}</dt>
              <dd>
                <Link className={styles.venueLink} to={`/venues/${detail.venue.slug}`}>
                  {detail.venue.name}
                </Link>
                <span className={styles.secondary}>{detail.court.name}</span>
              </dd>
            </div>
            <div>
<<<<<<< HEAD
              <dt>Thời gian</dt>
              <dd>
                <BookingTimeRange startAt={detail.startAt} endAt={detail.endAt} />
              </dd>
=======
              <dt>{tx('Thời gian', 'Time')}</dt>
              <dd><BookingTimeRange startAt={detail.startAt} endAt={detail.endAt} /></dd>
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
            </div>
            <div className={styles.total}>
              <dt>{tx('Tổng tiền', 'Total')}</dt>
              <dd>{formatCurrency(detail.totalPrice)}</dd>
            </div>
          </dl>
          <dl className={styles.notes}>
            {detail.payment && (
              <>
                <div><dt>Thanh toán</dt><dd><CustomerPaymentStatus payment={detail.payment} /></dd></div>
                <div><dt>Nội dung chuyển khoản</dt><dd>{detail.payment.code}</dd></div>
              </>
            )}
            <div>
<<<<<<< HEAD
              <dt>Số điện thoại liên hệ</dt>
              <dd>
                <a href={`tel:${detail.contactPhone}`}>{detail.contactPhone}</a>
              </dd>
            </div>
            {detail.note && (
              <div>
                <dt>Ghi chú</dt>
                <dd>{detail.note}</dd>
              </div>
            )}
            {detail.cancelReason && (
              <div>
                <dt>Lý do hủy</dt>
                <dd>{detail.cancelReason}</dd>
              </div>
            )}
            {detail.rejectReason && (
              <div>
                <dt>Lý do từ chối</dt>
                <dd>{detail.rejectReason}</dd>
              </div>
            )}
=======
              <dt>{tx('Số điện thoại liên hệ', 'Contact phone')}</dt>
              <dd><a href={`tel:${detail.contactPhone}`}>{detail.contactPhone}</a></dd>
            </div>
            {detail.note && <div><dt>{tx('Ghi chú', 'Note')}</dt><dd>{detail.note}</dd></div>}
            {detail.cancelReason && <div><dt>{tx('Lý do hủy', 'Cancellation reason')}</dt><dd>{detail.cancelReason}</dd></div>}
            {detail.rejectReason && <div><dt>{tx('Lý do từ chối', 'Rejection reason')}</dt><dd>{detail.rejectReason}</dd></div>}
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
          </dl>
          {detail.cancelDeadline && (
            <Alert
              className={styles.deadline}
              type="info"
              showIcon
              title={tx(
                `Hủy miễn phí trước ${formatDateTime(detail.cancelDeadline)}`,
                `Free cancellation before ${formatDateTime(detail.cancelDeadline)}`,
              )}
            />
          )}
          {(canCancel || canReview || !complaint || detail.recurringSeriesId) && (
            <div className={styles.actions}>
<<<<<<< HEAD
              {canCancel && (
                <Button danger onClick={() => setCancelOpen(true)}>
                  Hủy đơn
                </Button>
              )}
              {canReview && (
                <Button type="primary" onClick={() => setReviewOpen(true)}>
                  Đánh giá
                </Button>
              )}
              {!complaint && (
                <Tooltip title={!canComplain ? detail.complaintEligibility?.message : undefined}>
                  <span>
                    <Button disabled={!canComplain} onClick={() => setComplaintOpen(true)}>
                      Khiếu nại
                    </Button>
                  </span>
                </Tooltip>
              )}
              {detail.recurringSeriesId && (
                <Link to="/me/recurring">Đơn trong chuỗi lịch cố định</Link>
=======
              {canCancel && <Button danger onClick={() => setCancelOpen(true)}>{tx('Hủy đơn', 'Cancel booking')}</Button>}
              {canReview && <Button type="primary" onClick={() => setReviewOpen(true)}>{tx('Đánh giá', 'Write a review')}</Button>}
              {canComplain && <Button onClick={() => setComplaintOpen(true)}>{tx('Khiếu nại', 'File a complaint')}</Button>}
              {detail.recurringSeriesId && (
                <Link to="/me/recurring">
                  {tx('Đơn trong chuỗi lịch cố định', 'Part of a recurring booking series')}
                </Link>
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
              )}
            </div>
          )}
        </Section>
        {complaint && (
          <Section title="Khiếu nại của bạn">
            <p>
              <strong>{complaint.code}</strong> · {COMPLAINT_STATUS_LABELS[complaint.status]}
            </p>
            {complaint.latestResponse && <p>Phản hồi mới nhất: {complaint.latestResponse}</p>}
            {(complaint.status === 'WAITING_CUSTOMER' ||
              canAppealComplaint({
                status: complaint.status,
                resolvedAt: complaint.resolvedAt ? new Date(complaint.resolvedAt) : null,
                appealCount: complaint.appealCount,
                now: new Date(),
              })) && (
              <>
                <Input.TextArea
                  aria-label={
                    complaint.status === 'WAITING_CUSTOMER' ? 'Thông tin bổ sung' : 'Lý do phản đối'
                  }
                  value={complaintText}
                  onChange={(event) => setComplaintText(event.target.value)}
                  maxLength={1000}
                  showCount
                />
                <Button
                  onClick={() => {
                    const action =
                      complaint.status === 'WAITING_CUSTOMER'
                        ? supplement({
                            id: complaint.id,
                            input: { content: complaintText, attachments: [] },
                          })
                        : appeal({ id: complaint.id, input: { reason: complaintText } });
                    void action
                      .unwrap()
                      .then(() => {
                        setComplaintText('');
                        void message.success('Đã gửi thông tin');
                      })
                      .catch((error: unknown) => {
                        void message.error(getErrorMessage(error));
                      });
                  }}
                >
                  {complaint.status === 'WAITING_CUSTOMER' ? 'Gửi bổ sung' : 'Phản đối kết quả'}
                </Button>
              </>
            )}
          </Section>
        )}
        <div className={styles.supporting}>
          <Section title={tx('Chi tiết giá', 'Price breakdown')} className={styles.pricing}>
            {detail.priceBreakdown.length ? (
              <table className={styles.priceTable} aria-label={tx('Chi tiết giá', 'Price breakdown')}>
                <thead>
                  <tr>
<<<<<<< HEAD
                    <th scope="col">Khung giờ</th>
                    <th scope="col">Số tiền</th>
=======
                    <th scope="col">{tx('Khung giờ', 'Time slot')}</th>
                    <th scope="col">{tx('Số tiền', 'Amount')}</th>
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
                  </tr>
                </thead>
                <tbody>
                  {detail.priceBreakdown.map((item) => (
                    <tr key={item.startAt}>
                      <td>
                        <BookingTimeRange startAt={item.startAt} endAt={item.endAt} />
                        {item.label && <span className={styles.priceLabel}>{item.label}</span>}
                      </td>
                      <td>{formatCurrency(item.price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
<<<<<<< HEAD
            ) : (
              <p className={styles.empty}>Chưa có chi tiết giá.</p>
            )}
=======
            ) : <p className={styles.empty}>{tx('Chưa có chi tiết giá.', 'No price breakdown available.')}</p>}
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
          </Section>
          <Section title={tx('Lịch sử trạng thái', 'Status history')}>
            {detail.timeline.length ? (
              <Timeline
                className={styles.timeline}
                items={detail.timeline.map((item) => ({
                  key: `${item.status}-${item.at}`,
                  content: (
                    <div className={styles.event}>
                      <strong>{getBookingStatusLabel(item.status, language)}</strong>
                      <time dateTime={item.at}>{formatDateTime(item.at)}</time>
                    </div>
                  ),
                }))}
              />
<<<<<<< HEAD
            ) : (
              <p className={styles.empty}>Chưa có cập nhật trạng thái.</p>
            )}
=======
            ) : <p className={styles.empty}>{tx('Chưa có cập nhật trạng thái.', 'No status updates yet.')}</p>}
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
          </Section>
        </div>
        {detail.review && (
          <Section title={tx('Đánh giá của bạn', 'Your review')}>
            <RatingStars value={detail.review.rating} readOnly />
            {detail.review.comment && <p className={styles.comment}>{detail.review.comment}</p>}
            {detail.review.ownerReply && (
              <Alert
                type="info"
                title={tx('Phản hồi chủ sân', 'Owner reply')}
                description={detail.review.ownerReply}
              />
            )}
          </Section>
        )}
      </div>
      <Modal
<<<<<<< HEAD
        title="Hủy đơn"
        open={cancelOpen}
        confirmLoading={cancelState.isLoading}
        okText="Xác nhận hủy"
        cancelText="Đóng"
=======
        title={tx('Hủy đơn', 'Cancel booking')}
        open={cancelOpen}
        confirmLoading={cancelState.isLoading}
        okText={tx('Xác nhận hủy', 'Confirm cancellation')}
        cancelText={tx('Đóng', 'Close')}
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
        onCancel={() => setCancelOpen(false)}
        onOk={() => void submitCancel()}
      >
        {(cancelError || cancelState.isError) && (
<<<<<<< HEAD
          <Alert type="error" title={cancelError ?? getErrorMessage(cancelState.error)} />
        )}
        <Input.TextArea
          aria-label="Lý do hủy (không bắt buộc)"
=======
          <Alert type="error" title={cancelError ?? getErrorMessage(cancelState.error, language)} />
        )}
        <Input.TextArea
          aria-label={tx('Lý do hủy (không bắt buộc)', 'Cancellation reason (optional)')}
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
          maxLength={300}
          showCount
          value={reason}
          onChange={(event) => setReason(event.target.value)}
<<<<<<< HEAD
          placeholder="Lý do hủy (không bắt buộc)"
        />
      </Modal>
      <Modal
        title="Đánh giá sân"
=======
          placeholder={tx('Lý do hủy (không bắt buộc)', 'Cancellation reason (optional)')}
        />
      </Modal>
      <Modal
        title={tx('Đánh giá sân', 'Review venue')}
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
        open={reviewOpen}
        footer={null}
        onCancel={() => setReviewOpen(false)}
        destroyOnHidden
      >
        <ReviewForm bookingId={detail.id} onSuccess={() => setReviewOpen(false)} />
      </Modal>
      <Modal
<<<<<<< HEAD
        className="complaint-create-modal"
        title="Gửi khiếu nại"
=======
        title={tx('Gửi khiếu nại', 'Submit complaint')}
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
        open={complaintOpen}
        footer={null}
        onCancel={() => setComplaintOpen(false)}
        destroyOnHidden
      >
<<<<<<< HEAD
        <ComplaintForm
          venueId={detail.venue.id}
          bookingId={detail.id}
          totalPrice={detail.totalPrice}
          onSuccess={() => setComplaintOpen(false)}
        />
=======
        <ComplaintForm venueId={detail.venue.id} bookingId={detail.id} onSuccess={() => setComplaintOpen(false)} />
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
      </Modal>
    </>
  );
}
import { CustomerPaymentStatus } from '@/features/booking';
