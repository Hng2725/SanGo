import type { BookingStatus } from '../constants/booking-status';
import type { Sport } from '../constants/sports';
import type { OwnerPaymentSettingsDto } from './owner-payment-settings';
import type { PriceBreakdownItem } from './pricing';

export interface BookingDto {
  id: string;
  code: string;
  status: BookingStatus;
  court: { id: string; name: string; sport: Sport };
  venue: { id: string; name: string; slug: string; address: string };
  customer: { id: string; fullName: string; phone: string | null };
  startAt: string;
  endAt: string;
  totalPrice: number;
  priceBreakdown: PriceBreakdownItem[];
  contactPhone: string;
  note: string | null;
  cancelReason: string | null;
  rejectReason: string | null;
  recurringSeriesId: string | null;
  createdAt: string;
  payment?: PaymentStatusDto;
}

export interface HoldDto {
  id: string;
  courtId: string;
  startAt: string;
  endAt: string;
  expiresAt: string;
}

export interface CheckoutPaymentDto {
  transfer: OwnerPaymentSettingsDto | null;
  totalPrice: number;
  vietQr?: VietQrPaymentDto;
}

export interface PaymentStatusDto {
  code: string;
  status: 'MANUAL' | 'PENDING' | 'PAID' | 'REVIEW' | 'EXPIRED';
  expiresAt: string;
  bookingId?: string;
  recurringSeriesId?: string;
}

export interface VietQrPaymentDto extends PaymentStatusDto {
  payload: string;
  automatic?: boolean;
  transferContent?: string;
  sandbox?: boolean;
}
