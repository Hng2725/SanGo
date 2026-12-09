export const AppEvents = {
  BookingCreated: 'booking.created',
  BookingConfirmed: 'booking.confirmed',
  BookingRejected: 'booking.rejected',
  BookingCancelled: 'booking.cancelled',
  BookingCompleted: 'booking.completed',
  RecurringCreated: 'recurring.created',
  OwnerApproved: 'owner.approved',
  OwnerRejected: 'owner.rejected',
  ComplaintCreated: 'complaint.created',
  ComplaintUpdated: 'complaint.updated',
  ComplaintAppealed: 'complaint.appealed',
  ComplaintSupplemented: 'complaint.supplemented',
} as const;
export interface BookingEventPayload {
  bookingId: string;
}
export interface RecurringEventPayload {
  seriesId: string;
}
export interface OwnerEventPayload {
  userId: string;
  note?: string;
}
export interface ComplaintEventPayload {
  complaintId: string;
}
