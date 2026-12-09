import {
  BOOKING_STATUS_LABELS,
  ROLE_LABELS,
  SPORT_LABELS,
  type BookingStatus,
  type ComplaintStatus,
  type DayType,
  type ErrorCode,
  type OwnerStatus,
  type RecurringStatus,
  type Role,
  type SlotStatus,
  type Sport,
  type UserStatus,
  type VenueStatus,
} from '@sango/shared';
import type { Language } from '@/common/contexts/LanguageContext';

const ROLE_EN: Record<Role, string> = {
  CUSTOMER: 'Customer',
  OWNER: 'Venue owner',
  ADMIN: 'Administrator',
};

const SPORT_EN: Record<Sport, string> = {
  FOOTBALL: 'Mini football',
  BADMINTON: 'Badminton',
  PICKLEBALL: 'Pickleball',
  TENNIS: 'Tennis',
  BASKETBALL: 'Basketball',
  VOLLEYBALL: 'Volleyball',
};

const BOOKING_STATUS_EN: Record<BookingStatus, string> = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  COMPLETED: 'Completed',
  NO_SHOW: 'No-show',
  CANCELLED: 'Cancelled',
  REJECTED: 'Rejected',
};

const USER_STATUS_VI: Record<UserStatus, string> = {
  ACTIVE: 'Hoạt động',
  LOCKED: 'Đã khóa',
};
const USER_STATUS_EN: Record<UserStatus, string> = {
  ACTIVE: 'Active',
  LOCKED: 'Locked',
};

const OWNER_STATUS_VI: Record<OwnerStatus, string> = {
  NONE: 'Không áp dụng',
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
};
const OWNER_STATUS_EN: Record<OwnerStatus, string> = {
  NONE: 'N/A',
  PENDING: 'Pending approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

const DAY_TYPE_VI: Record<DayType, string> = {
  WEEKDAY: 'Ngày thường',
  WEEKEND: 'Cuối tuần',
};
const DAY_TYPE_EN: Record<DayType, string> = {
  WEEKDAY: 'Weekday',
  WEEKEND: 'Weekend',
};

const VENUE_STATUS_VI: Record<VenueStatus, string> = {
  ACTIVE: 'Đang hoạt động',
  HIDDEN: 'Đang ẩn',
};
const VENUE_STATUS_EN: Record<VenueStatus, string> = {
  ACTIVE: 'Active',
  HIDDEN: 'Hidden',
};

const COMPLAINT_STATUS_VI: Record<ComplaintStatus, string> = {
  OPEN: 'Mới mở',
  IN_PROGRESS: 'Đang xử lý',
  WAITING_CUSTOMER: 'Chờ khách bổ sung',
  RESOLVED: 'Đã giải quyết',
  REJECTED: 'Từ chối',
};
const COMPLAINT_STATUS_EN: Record<ComplaintStatus, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In progress',
  WAITING_CUSTOMER: 'Waiting for customer',
  RESOLVED: 'Resolved',
  REJECTED: 'Rejected',
};

const RECURRING_STATUS_VI: Record<RecurringStatus, string> = {
  ACTIVE: 'Đang hoạt động',
  CANCELLED: 'Đã hủy',
};
const RECURRING_STATUS_EN: Record<RecurringStatus, string> = {
  ACTIVE: 'Active',
  CANCELLED: 'Cancelled',
};

const SLOT_STATUS_VI: Record<SlotStatus, string> = {
  AVAILABLE: 'Còn trống',
  BOOKED: 'Đã đặt',
  HELD: 'Đang giữ chỗ',
  HELD_BY_ME: 'Bạn đang giữ',
  MAINTENANCE: 'Bảo trì',
  CLOSED: 'Đóng cửa',
  PAST: 'Đã qua',
};
const SLOT_STATUS_EN: Record<SlotStatus, string> = {
  AVAILABLE: 'Available',
  BOOKED: 'Booked',
  HELD: 'On hold',
  HELD_BY_ME: 'Held by you',
  MAINTENANCE: 'Maintenance',
  CLOSED: 'Closed',
  PAST: 'Past',
};

const WEEKDAY_VI_FULL = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'] as const;
const WEEKDAY_VI_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;
const WEEKDAY_EN_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const WEEKDAY_EN_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const ERROR_CODE_EN: Record<ErrorCode, string> = {
  VALIDATION_ERROR: 'Invalid input data. Please check your entries.',
  UNAUTHORIZED: 'Please sign in to continue.',
  INVALID_CREDENTIALS: 'Incorrect email or password.',
  FORBIDDEN: 'You do not have permission to perform this action.',
  ACCOUNT_LOCKED: 'Your account has been locked.',
  OWNER_NOT_APPROVED: 'Your venue owner account is pending administrator approval.',
  NOT_FOUND: 'The requested resource was not found.',
  EMAIL_TAKEN: 'This email is already registered.',
  SLOT_ALREADY_BOOKED: 'The selected time slot was just booked or held by someone else.',
  SLOT_UNAVAILABLE: 'The selected time slot is unavailable (closed, past, or under maintenance).',
  HOLD_EXPIRED: 'Your hold has expired or is no longer valid. Please select slots again.',
  INVALID_STATUS_TRANSITION: 'This booking status transition is not allowed.',
  CANCELLATION_NOT_ALLOWED: 'This booking cannot be cancelled under the cancellation policy.',
  MAINTENANCE_CONFLICT: 'The maintenance window overlaps with existing active bookings.',
  REVIEW_NOT_ALLOWED: 'You can only review a completed booking once.',
  CONFLICT: 'A conflict occurred while saving your changes.',
  TOO_MANY_REQUESTS: 'Too many requests. Please wait a moment and try again.',
  INTERNAL_ERROR: 'An unexpected server error occurred. Please try again later.',
};

export function getRoleLabel(role: Role, language: Language): string {
  return language === 'en' ? ROLE_EN[role] : ROLE_LABELS[role];
}

export function getSportLabel(sport: Sport, language: Language): string {
  return language === 'en' ? SPORT_EN[sport] : SPORT_LABELS[sport];
}

export function getBookingStatusLabel(status: BookingStatus, language: Language): string {
  return language === 'en' ? BOOKING_STATUS_EN[status] : BOOKING_STATUS_LABELS[status];
}

export function getUserStatusLabel(status: UserStatus, language: Language): string {
  return language === 'en' ? USER_STATUS_EN[status] : USER_STATUS_VI[status];
}

export function getOwnerStatusLabel(status: OwnerStatus, language: Language): string {
  return language === 'en' ? OWNER_STATUS_EN[status] : OWNER_STATUS_VI[status];
}

export function getDayTypeLabel(dayType: DayType, language: Language): string {
  return language === 'en' ? DAY_TYPE_EN[dayType] : DAY_TYPE_VI[dayType];
}

export function getVenueStatusLabel(status: VenueStatus, language: Language): string {
  return language === 'en' ? VENUE_STATUS_EN[status] : VENUE_STATUS_VI[status];
}

export function getComplaintStatusLabel(status: ComplaintStatus, language: Language): string {
  return language === 'en' ? COMPLAINT_STATUS_EN[status] : COMPLAINT_STATUS_VI[status];
}

export function getRecurringStatusLabel(status: RecurringStatus, language: Language): string {
  return language === 'en' ? RECURRING_STATUS_EN[status] : RECURRING_STATUS_VI[status];
}

export function getSlotStatusLabel(status: SlotStatus, language: Language): string {
  return language === 'en' ? SLOT_STATUS_EN[status] : SLOT_STATUS_VI[status];
}

export function getWeekdayLabel(
  dayOfWeek: number,
  language: Language,
  variant: 'full' | 'short' = 'full',
): string {
  const index = ((dayOfWeek % 7) + 7) % 7;
  if (language === 'en') {
    return variant === 'short' ? WEEKDAY_EN_SHORT[index] : WEEKDAY_EN_FULL[index];
  }
  return variant === 'short' ? WEEKDAY_VI_SHORT[index] : WEEKDAY_VI_FULL[index];
}

export function getErrorCodeEnMessage(code: ErrorCode): string {
  return ERROR_CODE_EN[code];
}
