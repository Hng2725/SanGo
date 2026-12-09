import type { BookingAction } from '../booking/booking-status-machine';
import type { BookingStatus } from '../constants/booking-status';
import type { BookingDto } from './booking';
import type { ReviewDto } from './review';

export interface BookingListItemDto extends BookingDto {
  allowedActions: BookingAction[];
}

/** Một dòng trong danh sách của chủ sân, kèm toàn bộ buổi khi thuộc chuỗi. */
export interface OwnerBookingGroupDto extends BookingListItemDto {
  seriesBookings?: BookingListItemDto[];
}

export interface BookingTimelineItem {
  status: BookingStatus;
  at: string;
}

export interface BookingDetailDto extends BookingListItemDto {
  cancelDeadline: string | null;
  timeline: BookingTimelineItem[];
  review: ReviewDto | null;
  venueCancelBeforeHours: number;
}
