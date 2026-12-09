import type { BookingAction } from '../booking/booking-status-machine';
import type { ComplaintEligibilityReason } from '../booking/complaint-status-machine';
import type { BookingStatus, ComplaintStatus } from '../constants/booking-status';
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

export interface BookingComplaintSummaryDto {
  id: string;
  code: string;
  status: ComplaintStatus;
  latestResponse: string | null;
  resolvedAt: string | null;
  appealCount: number;
}

export interface BookingDetailDto extends BookingListItemDto {
  cancelDeadline: string | null;
  timeline: BookingTimelineItem[];
  review: ReviewDto | null;
  venueCancelBeforeHours: number;
  activeComplaint: BookingComplaintSummaryDto | null;
  complaintEligibility: {
    allowed: boolean;
    reason: ComplaintEligibilityReason | null;
    message: string | null;
  };
}
