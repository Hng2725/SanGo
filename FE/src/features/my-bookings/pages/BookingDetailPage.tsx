import { ArrowLeftOutlined } from '@ant-design/icons';
import { Alert, App, Button, Input, Modal, Skeleton, Timeline, Tooltip } from 'antd';
import {
  BOOKING_STATUS_LABELS,
  COMPLAINT_STATUS_LABELS,
  canAppealComplaint,
  formatMinute,
  toVnParts,
} from '@sango/shared';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { getErrorMessage } from '@/common/api/errors';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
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
  const start = toVnParts(new Date(startAt));
  const end = toVnParts(new Date(endAt));

  if (start.dateStr !== end.dateStr) {
    return (
      <span className={styles.timeRange}>
        <span>
          Từ <time dateTime={startAt}>{formatDateTime(startAt)}</time>
        </span>
        <span>
          Đến <time dateTime={endAt}>{formatDateTime(endAt)}</time>
        </span>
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
  useDocumentTitle(booking.data ? `Đơn ${booking.data.code}` : 'Chi tiết đơn');

  if (booking.isLoading) return <Skeleton active />;
  if (booking.isError || !booking.data)
    return <Alert type="error" title={getErrorMessage(booking.error)} />;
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
      message.success('Đã hủy đơn');
      navigate(`/me/bookings/${id}`);
    } catch (error) {
      // The mutation error is rendered inside the dialog.
      setCancelError(getErrorMessage(error));
    }
  };

  return (
    <>
      <Link className={styles.backLink} to="/me/bookings" viewTransition>
        <ArrowLeftOutlined aria-hidden="true" /> Quay lại danh sách
      </Link>
      <PageHeader
        title={`Đơn ${detail.code}`}
        extra={
          <div className={styles.status}>
            <BookingStatusBadge status={detail.status} />
          </div>
        }
      />
      <div className={styles.details}>
        <Section title="Lịch đặt sân">
          <dl className={styles.summary}>
            <div>
              <dt>Cụm sân</dt>
              <dd>
                <Link className={styles.venueLink} to={`/venues/${detail.venue.slug}`}>
                  {detail.venue.name}
                </Link>
                <span className={styles.secondary}>{detail.court.name}</span>
              </dd>
            </div>
            <div>
              <dt>Thời gian</dt>
              <dd>
                <BookingTimeRange startAt={detail.startAt} endAt={detail.endAt} />
              </dd>
            </div>
            <div className={styles.total}>
              <dt>Tổng tiền</dt>
              <dd>{formatCurrency(detail.totalPrice)}</dd>
            </div>
          </dl>
          <dl className={styles.notes}>
            <div>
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
          </dl>
          {detail.cancelDeadline && (
            <Alert
              className={styles.deadline}
              type="info"
              showIcon
              title={`Hủy miễn phí trước ${formatDateTime(detail.cancelDeadline)}`}
            />
          )}
          {(canCancel || canReview || !complaint || detail.recurringSeriesId) && (
            <div className={styles.actions}>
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
          <Section title="Chi tiết giá" className={styles.pricing}>
            {detail.priceBreakdown.length ? (
              <table className={styles.priceTable} aria-label="Chi tiết giá">
                <thead>
                  <tr>
                    <th scope="col">Khung giờ</th>
                    <th scope="col">Số tiền</th>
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
            ) : (
              <p className={styles.empty}>Chưa có chi tiết giá.</p>
            )}
          </Section>
          <Section title="Lịch sử trạng thái">
            {detail.timeline.length ? (
              <Timeline
                className={styles.timeline}
                items={detail.timeline.map((item) => ({
                  key: `${item.status}-${item.at}`,
                  content: (
                    <div className={styles.event}>
                      <strong>{BOOKING_STATUS_LABELS[item.status]}</strong>
                      <time dateTime={item.at}>{formatDateTime(item.at)}</time>
                    </div>
                  ),
                }))}
              />
            ) : (
              <p className={styles.empty}>Chưa có cập nhật trạng thái.</p>
            )}
          </Section>
        </div>
        {detail.review && (
          <Section title="Đánh giá của bạn">
            <RatingStars value={detail.review.rating} readOnly />
            {detail.review.comment && <p className={styles.comment}>{detail.review.comment}</p>}
            {detail.review.ownerReply && (
              <Alert type="info" title="Phản hồi chủ sân" description={detail.review.ownerReply} />
            )}
          </Section>
        )}
      </div>
      <Modal
        title="Hủy đơn"
        open={cancelOpen}
        confirmLoading={cancelState.isLoading}
        okText="Xác nhận hủy"
        cancelText="Đóng"
        onCancel={() => setCancelOpen(false)}
        onOk={() => void submitCancel()}
      >
        {(cancelError || cancelState.isError) && (
          <Alert type="error" title={cancelError ?? getErrorMessage(cancelState.error)} />
        )}
        <Input.TextArea
          aria-label="Lý do hủy (không bắt buộc)"
          maxLength={300}
          showCount
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Lý do hủy (không bắt buộc)"
        />
      </Modal>
      <Modal
        title="Đánh giá sân"
        open={reviewOpen}
        footer={null}
        onCancel={() => setReviewOpen(false)}
        destroyOnHidden
      >
        <ReviewForm bookingId={detail.id} onSuccess={() => setReviewOpen(false)} />
      </Modal>
      <Modal
        className="complaint-create-modal"
        title="Gửi khiếu nại"
        open={complaintOpen}
        footer={null}
        onCancel={() => setComplaintOpen(false)}
        destroyOnHidden
      >
        <ComplaintForm
          venueId={detail.venue.id}
          bookingId={detail.id}
          totalPrice={detail.totalPrice}
          onSuccess={() => setComplaintOpen(false)}
        />
      </Modal>
    </>
  );
}
