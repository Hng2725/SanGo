import type { Prisma } from '@prisma/client';
import type { PaymentStatusDto } from '@sango/shared';

export const paymentStatusSelect = {
  code: true,
  expiresAt: true,
  verificationEnabled: true,
  transactionId: true,
  paidAt: true,
  completionFailedAt: true,
} satisfies Prisma.BookingPaymentSelect;

type PaymentStatusRecord = Prisma.BookingPaymentGetPayload<{ select: typeof paymentStatusSelect }>;

export function toPaymentStatus(record: PaymentStatusRecord, now: Date): PaymentStatusDto {
  let status: PaymentStatusDto['status'] = 'PENDING';
  if (record.completionFailedAt) status = 'REVIEW';
  else if (record.paidAt) status = 'PAID';
  else if (record.transactionId) status = 'REVIEW';
  else if (!record.verificationEnabled) status = 'MANUAL';
  else if (record.expiresAt <= now) status = 'EXPIRED';
  return { code: record.code, status, expiresAt: record.expiresAt.toISOString() };
}
