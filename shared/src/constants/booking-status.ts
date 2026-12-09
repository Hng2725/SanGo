export const BOOKING_STATUSES = ['PENDING', 'CONFIRMED', 'COMPLETED', 'NO_SHOW', 'CANCELLED', 'REJECTED'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  COMPLETED: 'Hoàn thành',
  NO_SHOW: 'Không đến sân',
  CANCELLED: 'Đã hủy',
  REJECTED: 'Từ chối',
};
export const REFUND_STATUSES = ['NONE', 'PENDING', 'COMPLETED'] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];
export const PAYMENT_TX_STATUSES = ['MATCHED', 'UNDERPAID', 'OVERPAID', 'LATE', 'DUPLICATE'] as const;
export type PaymentTxStatus = (typeof PAYMENT_TX_STATUSES)[number];
export const DAY_TYPES = ['WEEKDAY', 'WEEKEND'] as const;
export type DayType = (typeof DAY_TYPES)[number];
export const VENUE_STATUSES = ['ACTIVE', 'HIDDEN'] as const;
export type VenueStatus = (typeof VENUE_STATUSES)[number];

export const COMPLAINT_STATUSES = [
  'OPEN',
  'IN_PROGRESS',
  'WAITING_CUSTOMER',
  'RESOLVED',
  'REJECTED',
] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];
export const COMPLAINT_STATUS_LABELS: Record<ComplaintStatus, string> = {
  OPEN: 'Mới gửi',
  IN_PROGRESS: 'Đang xử lý',
  WAITING_CUSTOMER: 'Chờ khách bổ sung',
  RESOLVED: 'Đã giải quyết',
  REJECTED: 'Từ chối',
};

export const COMPLAINT_TYPES = [
  'COURT_QUALITY',
  'SERVICE_ATTITUDE',
  'WRONG_TIME_OR_COURT',
  'PAYMENT_REFUND',
  'OWNER_CANCELLED',
  'OTHER',
] as const;
export type ComplaintType = (typeof COMPLAINT_TYPES)[number];
export const COMPLAINT_TYPE_LABELS: Record<ComplaintType, string> = {
  COURT_QUALITY: 'Chất lượng sân',
  SERVICE_ATTITUDE: 'Thái độ phục vụ',
  WRONG_TIME_OR_COURT: 'Sai giờ / sai sân',
  PAYMENT_REFUND: 'Thanh toán, hoàn tiền',
  OWNER_CANCELLED: 'Chủ sân hủy',
  OTHER: 'Khác',
};

export const COMPLAINT_DESIRED_RESOLUTIONS = [
  'FULL_REFUND',
  'PARTIAL_REFUND',
  'RESCHEDULE',
  'NOTE_ONLY',
] as const;
export type ComplaintDesiredResolution = (typeof COMPLAINT_DESIRED_RESOLUTIONS)[number];
export const COMPLAINT_DESIRED_RESOLUTION_LABELS: Record<ComplaintDesiredResolution, string> = {
  FULL_REFUND: 'Hoàn tiền toàn phần',
  PARTIAL_REFUND: 'Hoàn tiền một phần',
  RESCHEDULE: 'Đổi lịch',
  NOTE_ONLY: 'Chỉ ghi nhận',
};

export const COMPLAINT_RESOLUTION_TYPES = [
  'FULL_REFUND',
  'PARTIAL_REFUND',
  'RESCHEDULE',
  'APOLOGY_OR_EXPLANATION',
  'NO_ACTION',
] as const;
export type ComplaintResolutionType = (typeof COMPLAINT_RESOLUTION_TYPES)[number];
export const COMPLAINT_RESOLUTION_TYPE_LABELS: Record<ComplaintResolutionType, string> = {
  FULL_REFUND: 'Hoàn tiền toàn phần',
  PARTIAL_REFUND: 'Hoàn tiền một phần',
  RESCHEDULE: 'Đổi lịch',
  APOLOGY_OR_EXPLANATION: 'Xin lỗi / giải thích',
  NO_ACTION: 'Từ chối hỗ trợ',
};

export const COMPLAINT_REFUND_STATUSES = ['NONE', 'PENDING', 'COMPLETED'] as const;
export type ComplaintRefundStatus = (typeof COMPLAINT_REFUND_STATUSES)[number];
export const COMPLAINT_REFUND_STATUS_LABELS: Record<ComplaintRefundStatus, string> = {
  NONE: 'Không hoàn tiền',
  PENDING: 'Chờ hoàn tiền',
  COMPLETED: 'Đã hoàn tiền',
};

export const COMPLAINT_ATTACHMENT_TYPES = ['IMAGE', 'VIDEO'] as const;
export type ComplaintAttachmentType = (typeof COMPLAINT_ATTACHMENT_TYPES)[number];

export const RECURRING_STATUSES = ['ACTIVE', 'CANCELLED'] as const;
export type RecurringStatus = (typeof RECURRING_STATUSES)[number];
