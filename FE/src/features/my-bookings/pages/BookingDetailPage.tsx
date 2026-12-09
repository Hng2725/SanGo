import { ArrowLeftOutlined, UploadOutlined } from '@ant-design/icons';
import { Alert, App, Button, Input, Modal, Skeleton, Space, Timeline, Tooltip, Upload } from 'antd';
import {
  COMPLAINT_OPEN_STATUSES,
  MAX_COMPLAINT_ATTACHMENTS,
  MAX_COMPLAINT_IMAGE_BYTES,
  MAX_COMPLAINT_VIDEO_BYTES,
  canAppealComplaint,
  formatMinute,
  toVnParts,
  type UploadedComplaintAttachmentDto,
} from '@sango/shared';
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
import { RescheduleBookingModal } from '../components/RescheduleBookingModal';
import { useCancelBookingMutation, useGetBookingQuery } from '../api/myBookingsApi';
import { CustomerPaymentStatus } from '@/features/booking';
import { RatingStars, ReviewForm } from '@/features/reviews';
import {
  ComplaintAttachment,
  ComplaintForm,
  getComplaintEligibilityMessage,
  getComplaintStatusLabel,
} from '@/features/complaints';
import {
  useAppealComplaintMutation,
  useRemoveComplaintAttachmentMutation,
  useSupplementComplaintMutation,
  useUploadComplaintAttachmentMutation,
} from '@/features/complaints/api/complaintsApi';
import styles from './BookingDetailPage.module.css';

function BookingTimeRange({ startAt, endAt }: { startAt: string; endAt: string }) {
  const { tx } = useLanguage();
  const start = toVnParts(new Date(startAt));
  const end = toVnParts(new Date(endAt));

  if (start.dateStr !== end.dateStr) {
    return (
      <span className={styles.timeRange}>
        <span>
          {tx('Từ', 'From')} <time dateTime={startAt}>{formatDateTime(startAt)}</time>
        </span>
        <span>
          {tx('Đến', 'To')} <time dateTime={endAt}>{formatDateTime(endAt)}</time>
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
  const { language, tx } = useLanguage();
  const [reason, setReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [complaintOpen, setComplaintOpen] = useState(false);
  const [renderedAt] = useState(() => Date.now());
  const [complaintText, setComplaintText] = useState('');
  const [supplementFiles, setSupplementFiles] = useState<UploadedComplaintAttachmentDto[]>([]);
  const [appeal] = useAppealComplaintMutation();
  const [supplement] = useSupplementComplaintMutation();
  const [uploadAttachment, uploadAttachmentState] = useUploadComplaintAttachmentMutation();
  const [removeAttachment, removeAttachmentState] = useRemoveComplaintAttachmentMutation();
  const booking = useGetBookingQuery(id, { skip: !id });
  const [cancel, cancelState] = useCancelBookingMutation();
  useDocumentTitle(
    booking.data
      ? tx(`Đơn ${booking.data.code}`, `Booking ${booking.data.code}`)
      : tx('Chi tiết đơn', 'Booking details'),
  );

  if (booking.isLoading) return <Skeleton active />;
  if (booking.isError || !booking.data)
    return <Alert type="error" title={getErrorMessage(booking.error, language)} />;
  const detail = booking.data;
  const isPaidOrConfirmed =
    detail.status === 'CONFIRMED' || detail.payment?.status === 'PAID';
  const pastCancelDeadline =
    isPaidOrConfirmed &&
    detail.cancelDeadline != null &&
    Date.parse(detail.cancelDeadline) <= renderedAt;
  const canReschedule =
    (detail.status === 'PENDING' || detail.status === 'CONFIRMED') &&
    Date.parse(detail.startAt) > renderedAt &&
    !pastCancelDeadline;
  const canCancel = detail.allowedActions.includes('CANCEL');
  const canReview = detail.allowedActions.includes('REVIEW');
  const canComplain =
    detail.complaintEligibility?.allowed ?? detail.allowedActions.includes('COMPLAIN');
  const complaint = detail.activeComplaint;
  const hasOpenComplaint = Boolean(
    complaint && COMPLAINT_OPEN_STATUSES.includes(complaint.status),
  );

  const addSupplementFile = async (file: File) => {
    const isImage = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
    const isVideo = ['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type);
    if (
      (!isImage && !isVideo) ||
      !file.size ||
      file.size > (isImage ? MAX_COMPLAINT_IMAGE_BYTES : MAX_COMPLAINT_VIDEO_BYTES)
    ) {
      void message.error(
        tx(
          'Chọn ảnh JPG, PNG, WebP tối đa 5 MB hoặc video MP4, WebM, MOV tối đa 50 MB',
          'Choose a JPG, PNG, or WebP image (max 5 MB) or an MP4, WebM, or MOV video (max 50 MB)',
        ),
      );
      return;
    }
    try {
      const uploaded = await uploadAttachment(file).unwrap();
      setSupplementFiles((prev) => [...prev, uploaded]);
    } catch (error) {
      void message.error(getErrorMessage(error, language));
    }
  };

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
        title={tx(`Đơn ${detail.code}`, `Booking ${detail.code}`)}
        extra={
          <div className={styles.status}>
            <BookingStatusBadge status={detail.status} />
          </div>
        }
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
              <dt>{tx('Thời gian', 'Time')}</dt>
              <dd>
                <BookingTimeRange startAt={detail.startAt} endAt={detail.endAt} />
              </dd>
            </div>
            <div className={styles.total}>
              <dt>{tx('Tổng tiền', 'Total')}</dt>
              <dd>{formatCurrency(detail.totalPrice)}</dd>
            </div>
          </dl>
          <dl className={styles.notes}>
            {detail.payment && (
              <>
                <div>
                  <dt>{tx('Thanh toán', 'Payment')}</dt>
                  <dd><CustomerPaymentStatus payment={detail.payment} /></dd>
                </div>
                <div>
                  <dt>{tx('Nội dung chuyển khoản', 'Transfer note')}</dt>
                  <dd>{detail.payment.transferContent ?? detail.payment.code}</dd>
                </div>
              </>
            )}
            {detail.refundStatus && detail.refundStatus !== 'NONE' && (
              <>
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
                {detail.refundNote && (
                  <div>
                    <dt>{tx('Ghi chú hoàn tiền', 'Refund note')}</dt>
                    <dd>{detail.refundNote}</dd>
                  </div>
                )}
              </>
            )}
            <div>
              <dt>{tx('Số điện thoại liên hệ', 'Contact phone')}</dt>
              <dd>
                <a href={`tel:${detail.contactPhone}`}>{detail.contactPhone}</a>
              </dd>
            </div>
            {detail.note && (
              <div>
                <dt>{tx('Ghi chú', 'Note')}</dt>
                <dd>{detail.note}</dd>
              </div>
            )}
            {detail.cancelReason && (
              <div>
                <dt>{tx('Lý do hủy', 'Cancellation reason')}</dt>
                <dd>{detail.cancelReason}</dd>
              </div>
            )}
            {detail.rejectReason && (
              <div>
                <dt>{tx('Lý do từ chối', 'Rejection reason')}</dt>
                <dd>{detail.rejectReason}</dd>
              </div>
            )}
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
          {(canReschedule || canCancel || canReview || !hasOpenComplaint || detail.recurringSeriesId) && (
            <div className={styles.actions}>
              {canReschedule && (
                <Button onClick={() => setRescheduleOpen(true)}>
                  {tx('Đổi giờ', 'Reschedule')}
                </Button>
              )}
              {canCancel && (
                <Button danger onClick={() => setCancelOpen(true)}>
                  {tx('Hủy đơn', 'Cancel booking')}
                </Button>
              )}
              {canReview && (
                <Button type="primary" onClick={() => setReviewOpen(true)}>
                  {tx('Đánh giá', 'Write a review')}
                </Button>
              )}
              {!hasOpenComplaint && (
                <Tooltip
                  title={
                    !canComplain
                      ? getComplaintEligibilityMessage(
                          detail.complaintEligibility?.reason,
                          detail.complaintEligibility?.message,
                          language,
                        )
                      : undefined
                  }
                >
                  <span>
                    <Button disabled={!canComplain} onClick={() => setComplaintOpen(true)}>
                      {tx('Khiếu nại', 'File a complaint')}
                    </Button>
                  </span>
                </Tooltip>
              )}
              {detail.recurringSeriesId && (
                <Link to="/me/recurring">
                  {tx('Đơn trong chuỗi lịch cố định', 'Part of a recurring booking series')}
                </Link>
              )}
            </div>
          )}
        </Section>
        {complaint && (
          <Section title={tx('Khiếu nại của bạn', 'Your complaint')}>
            <p>
              <strong>{complaint.code}</strong> ·{' '}
              {getComplaintStatusLabel(complaint.status, language)}
            </p>
            {complaint.latestResponse && (
              <p>
                {tx('Phản hồi mới nhất:', 'Latest response:')} {complaint.latestResponse}
              </p>
            )}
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
                    complaint.status === 'WAITING_CUSTOMER'
                      ? tx('Thông tin bổ sung', 'Additional information')
                      : tx('Lý do phản đối', 'Appeal reason')
                  }
                  value={complaintText}
                  onChange={(event) => setComplaintText(event.target.value)}
                  maxLength={complaint.status === 'WAITING_CUSTOMER' ? 2000 : 1000}
                  showCount
                />
                {complaint.status === 'WAITING_CUSTOMER' && (
                  <div style={{ marginTop: 8, marginBottom: 8 }}>
                    <Upload
                      showUploadList={false}
                      accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                      beforeUpload={(file) => {
                        void addSupplementFile(file);
                        return false;
                      }}
                      disabled={
                        supplementFiles.length >= MAX_COMPLAINT_ATTACHMENTS ||
                        uploadAttachmentState.isLoading ||
                        removeAttachmentState.isLoading
                      }
                    >
                      <Button
                        icon={<UploadOutlined />}
                        size="small"
                        loading={uploadAttachmentState.isLoading}
                      >
                        {tx('Thêm minh chứng', 'Add evidence')}
                      </Button>
                    </Upload>
                    {supplementFiles.length > 0 && (
                      <Space orientation="vertical" style={{ display: 'flex', marginTop: 8 }}>
                        {supplementFiles.map((file) => (
                          <div key={file.url}>
                            <ComplaintAttachment {...file} /> <span>{file.fileName}</span>{' '}
                            <Button
                              size="small"
                              disabled={removeAttachmentState.isLoading}
                              onClick={() => {
                                void removeAttachment(file.url)
                                  .unwrap()
                                  .then(() =>
                                    setSupplementFiles((prev) =>
                                      prev.filter((item) => item.url !== file.url),
                                    ),
                                  )
                                  .catch((error: unknown) => {
                                    void message.error(getErrorMessage(error, language));
                                  });
                              }}
                            >
                              {tx('Xóa', 'Remove')}
                            </Button>
                          </div>
                        ))}
                      </Space>
                    )}
                  </div>
                )}
                <Button
                  disabled={uploadAttachmentState.isLoading || removeAttachmentState.isLoading}
                  onClick={() => {
                    const action =
                      complaint.status === 'WAITING_CUSTOMER'
                        ? supplement({
                            id: complaint.id,
                            input: { content: complaintText, attachments: supplementFiles },
                          })
                        : appeal({ id: complaint.id, input: { reason: complaintText } });
                    void action
                      .unwrap()
                      .then(() => {
                        setComplaintText('');
                        setSupplementFiles([]);
                        void message.success(tx('Đã gửi thông tin', 'Information submitted'));
                      })
                      .catch((error: unknown) => {
                        void message.error(getErrorMessage(error, language));
                      });
                  }}
                >
                  {complaint.status === 'WAITING_CUSTOMER'
                    ? tx('Gửi bổ sung', 'Submit details')
                    : tx('Phản đối kết quả', 'Appeal resolution')}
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
                    <th scope="col">{tx('Khung giờ', 'Time slot')}</th>
                    <th scope="col">{tx('Số tiền', 'Amount')}</th>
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
              <p className={styles.empty}>
                {tx('Chưa có chi tiết giá.', 'No price breakdown available.')}
              </p>
            )}
          </Section>
          <Section title={tx('Lịch sử trạng thái', 'Status history')}>
            {detail.timeline.length ? (
              <Timeline
                className={styles.timeline}
                items={detail.timeline.map((item) => ({
                  key: `${item.status}-${item.at}`,
                  content: (
                    <div className={styles.event}>
                      <strong>
                        {item.status === 'NO_SHOW'
                          ? tx('Không đến sân', 'No-show')
                          : getBookingStatusLabel(item.status, language)}
                      </strong>
                      <time dateTime={item.at}>{formatDateTime(item.at)}</time>
                    </div>
                  ),
                }))}
              />
            ) : (
              <p className={styles.empty}>
                {tx('Chưa có cập nhật trạng thái.', 'No status updates yet.')}
              </p>
            )}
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
        title={tx('Hủy đơn', 'Cancel booking')}
        open={cancelOpen}
        confirmLoading={cancelState.isLoading}
        okText={tx('Xác nhận hủy', 'Confirm cancellation')}
        cancelText={tx('Đóng', 'Close')}
        onCancel={() => setCancelOpen(false)}
        onOk={() => void submitCancel()}
      >
        {(cancelError || cancelState.isError) && (
          <Alert
            type="error"
            title={cancelError ?? getErrorMessage(cancelState.error, language)}
          />
        )}
        <Input.TextArea
          aria-label={tx('Lý do hủy (không bắt buộc)', 'Cancellation reason (optional)')}
          maxLength={300}
          showCount
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={tx('Lý do hủy (không bắt buộc)', 'Cancellation reason (optional)')}
        />
      </Modal>
      <RescheduleBookingModal
        booking={detail}
        open={rescheduleOpen}
        onClose={() => setRescheduleOpen(false)}
      />
      <Modal
        title={tx('Đánh giá sân', 'Write a review')}
        open={reviewOpen}
        footer={null}
        onCancel={() => setReviewOpen(false)}
        destroyOnHidden
      >
        <ReviewForm bookingId={detail.id} onSuccess={() => setReviewOpen(false)} />
      </Modal>
      <Modal
        className="complaint-create-modal"
        title={tx('Gửi khiếu nại', 'File a complaint')}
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
