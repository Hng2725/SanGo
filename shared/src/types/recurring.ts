import type { RecurringStatus } from '../constants/booking-status';
import type { Sport } from '../constants/sports';
import type { BookingDto, CheckoutPaymentDto, PaymentStatusDto } from './booking';

export type RecurringConflictReason = 'BOOKED' | 'MAINTENANCE' | 'CLOSED' | 'PAST';

export interface RecurringPreviewItemDto {
  date: string;
  startAt: string;
  endAt: string;
  available: boolean;
  reason: RecurringConflictReason | null;
  price: number | null;
}

export interface RecurringPreviewDto {
  courtName: string;
  sport: Sport;
  venueName: string;
  venueSlug: string;
  items: RecurringPreviewItemDto[];
  totalAvailablePrice: number;
}

export interface RecurringPaymentDto extends CheckoutPaymentDto {
  venueName: string;
  courtName: string;
  availableDates: string[];
  skippedDates: string[];
}

export interface RecurringHoldDto extends RecurringPaymentDto {
  holdIds: string[];
  expiresAt: string;
}

export interface RecurringSeriesDto {
  id: string;
  customerId: string;
  courtId: string;
  court: { id: string; name: string; sport: Sport };
  venue: { id: string; name: string; slug: string; address: string };
  dayOfWeek: number;
  startMinute: number;
  slotCount: number;
  firstDate: string;
  weeks: number;
  status: RecurringStatus;
  createdAt: string;
  bookings: { id: string; code: string; startAt: string; endAt: string; totalPrice: number; status: import('../constants/booking-status').BookingStatus }[];
  payment?: PaymentStatusDto;
  bookingStats: {
    total: number;
    pending: number;
    confirmed: number;
    completed: number;
    cancelled: number;
    rejected: number;
  };
}

export interface CreateRecurringResultDto {
  series: RecurringSeriesDto;
  created: BookingDto[];
  skippedDates: string[];
}

export interface CancelRecurringResultDto {
  series: RecurringSeriesDto;
  cancelledCount: number;
  skippedCount: number;
}

export interface ConfirmRecurringResultDto {
  series: RecurringSeriesDto;
  confirmedCount: number;
}
