export const AppEvents = {
  BookingCreated: 'booking.created',
  BookingConfirmed: 'booking.confirmed',
  BookingRejected: 'booking.rejected',
  BookingCancelled: 'booking.cancelled',
  BookingCompleted: 'booking.completed',
  RecurringCreated: 'recurring.created',
  RecurringConfirmed: 'recurring.confirmed',
  RecurringCancelled: 'recurring.cancelled',
  OwnerApproved: 'owner.approved',
  OwnerRejected: 'owner.rejected',
  PaymentNeedsReview: 'payment.needs_review',
  PasswordResetRequested: 'auth.password_reset_requested',
  AccountStatusChanged: 'admin.account_status_changed',
  ComplaintUpdated: 'complaint.updated',
} as const;
export interface BookingEventPayload {
  bookingId: string;
}
export interface RecurringEventPayload {
  seriesId: string;
  count?: number;
}
export interface OwnerEventPayload {
  userId: string;
  note?: string;
}
export interface PaymentReviewEventPayload {
  paymentCode: string;
  reason?: string;
}
export interface PasswordResetEventPayload {
  email: string;
  fullName: string;
  token: string;
}
export interface AccountStatusChangedPayload {
  userId: string;
  status: 'ACTIVE' | 'LOCKED';
  reason?: string;
}
export interface ComplaintUpdatedPayload {
  complaintId: string;
}
