import type {
  BookingStatus,
  ComplaintAttachmentType,
  ComplaintDesiredResolution,
  ComplaintRefundStatus,
  ComplaintResolutionType,
  ComplaintStatus,
  ComplaintType,
} from '../constants/booking-status';

export interface ComplaintAttachmentDto {
  id: string;
  url: string;
  type: ComplaintAttachmentType;
  size: number;
  mimeType: string;
  fileName: string;
}

export interface UploadedComplaintAttachmentDto {
  url: string;
  type: ComplaintAttachmentType;
  size: number;
  mimeType: string;
  fileName: string;
}

export interface ComplaintEventDto {
  id: string;
  actorId: string | null;
  actorName: string | null;
  actorRole: string | null;
  fromStatus: ComplaintStatus | null;
  toStatus: ComplaintStatus;
  message: string;
  isInternal: boolean;
  createdAt: string;
}

export interface ComplaintBookingSummaryDto {
  id: string;
  code: string;
  status: BookingStatus;
  courtName: string;
  venueName: string;
  startAt: string;
  endAt: string;
  totalPrice: number;
  paymentStatusLabel: string;
}

export interface ComplaintAssigneeOptionDto {
  id: string;
  fullName: string;
  roleLabel: string;
}

export interface ComplaintDto {
  id: string;
  code: string;
  venueId: string;
  venue: { id: string; name: string };
  bookingId: string | null;
  bookingCode: string | null;
  booking: ComplaintBookingSummaryDto | null;
  author: { id: string; fullName: string; email: string; phone: string | null };
  type: ComplaintType;
  title: string | null;
  content: string;
  desiredResolution: ComplaintDesiredResolution;
  requestedAmount: number | null;
  contactPhone: string | null;
  status: ComplaintStatus;
  assigneeId: string | null;
  handledBy: { id: string; fullName: string } | null;
  resolutionType: ComplaintResolutionType | null;
  refundAmount: number | null;
  refundStatus: ComplaintRefundStatus;
  rejectReason: string | null;
  adminResponse: string | null;
  draftResponse: string | null;
  draftRejectReason: string | null;
  draftStatus: ComplaintStatus | null;
  internalNote: string | null;
  firstRespondedAt: string | null;
  firstResponseDueAt: string;
  dueAt: string;
  resolvedAt: string | null;
  appealCount: number;
  appealedAt: string | null;
  attachments: ComplaintAttachmentDto[];
  events: ComplaintEventDto[];
  createdAt: string;
  updatedAt: string;
}

export interface ComplaintDetailDto extends ComplaintDto {
  assigneeOptions: ComplaintAssigneeOptionDto[];
}

export interface ComplaintNotificationDto {
  id: string;
  complaintId: string;
  message: string;
  readAt: string | null;
  createdAt: string;
}

export interface ComplaintVenueOptionDto {
  id: string;
  name: string;
}
