import type { BookingStatus, PaymentTxStatus, RefundStatus } from '../constants/booking-status';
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
  refundStatus?: RefundStatus;
  refundAmount?: number;
  refundedAt?: string | null;
  refundNote?: string | null;
  isWalkIn?: boolean;
  walkInCustomerName?: string | null;
}

export interface PaymentTransactionDto {
  id: string;
  providerTransactionId: string;
  amount: number;
  transferAt: string;
  status: PaymentTxStatus;
}

export interface PaymentReviewItemDto {
  code: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  amount: number;
  receivedAmount: number | null;
  status: PaymentStatusDto['status'];
  expiresAt: string;
  paidAt: string | null;
  completionFailedAt: string | null;
  failureReason: string | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
  transactions: PaymentTransactionDto[];
  createdAt: string;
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
  failureReason?: string | null;
  transferContent?: string;
  serverNow?: string;
}

export interface VietQrPaymentDto extends PaymentStatusDto {
  payload: string;
  automatic?: boolean;
  transferContent?: string;
  sandbox?: boolean;
}
