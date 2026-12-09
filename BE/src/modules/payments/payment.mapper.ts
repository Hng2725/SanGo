import type { Prisma } from '@prisma/client';
import type { PaymentReviewItemDto, PaymentStatusDto } from '@sango/shared';

export const VIETINBANK_BIN = '970415';

export function formatTransferContent(code: string, bankBin?: string | null): string {
  return bankBin === VIETINBANK_BIN ? `SEVQR ${code}` : code;
}

export const paymentStatusSelect = {
  code: true,
  expiresAt: true,
  verificationEnabled: true,
  transactionId: true,
  paidAt: true,
  completionFailedAt: true,
  failureReason: true,
  bankBin: true,
  amount: true,
  receivedAmount: true,
} satisfies Prisma.BookingPaymentSelect;

export type PaymentStatusRecord = Omit<
  Prisma.BookingPaymentGetPayload<{ select: typeof paymentStatusSelect }>,
  'failureReason' | 'bankBin' | 'amount' | 'receivedAmount'
> & {
  failureReason?: string | null;
  bankBin?: string | null;
  amount?: number;
  receivedAmount?: number | null;
};

export function toPaymentStatus(record: PaymentStatusRecord, now: Date): PaymentStatusDto {
  let status: PaymentStatusDto['status'] = 'PENDING';
  if (record.completionFailedAt) status = 'REVIEW';
  else if (record.paidAt) status = 'PAID';
  else if (record.transactionId || record.failureReason) status = 'REVIEW';
  else if (!record.verificationEnabled) status = 'MANUAL';
  else if (record.expiresAt <= now) status = 'EXPIRED';
  return {
    code: record.code,
    status,
    expiresAt: record.expiresAt.toISOString(),
    failureReason: record.failureReason ?? null,
    transferContent: formatTransferContent(record.code, record.bankBin),
    serverNow: now.toISOString(),
  };
}

export const paymentReviewInclude = {
  customer: {
    select: { fullName: true, email: true },
  },
  transactions: {
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      providerTransactionId: true,
      amount: true,
      transferAt: true,
      status: true,
    },
  },
} satisfies Prisma.BookingPaymentInclude;

export type PaymentReviewRecord = Prisma.BookingPaymentGetPayload<{
  include: typeof paymentReviewInclude;
}>;

export function toPaymentReviewItemDto(
  record: PaymentReviewRecord,
  now: Date,
): PaymentReviewItemDto {
  const statusInfo = toPaymentStatus(record, now);
  return {
    code: record.code,
    customerId: record.customerId,
    customerName: record.customer?.fullName,
    customerEmail: record.customer?.email,
    amount: record.amount,
    receivedAmount: record.receivedAmount,
    status: statusInfo.status,
    expiresAt: record.expiresAt.toISOString(),
    paidAt: record.paidAt ? record.paidAt.toISOString() : null,
    completionFailedAt: record.completionFailedAt ? record.completionFailedAt.toISOString() : null,
    failureReason: record.failureReason,
    resolvedAt: record.resolvedAt ? record.resolvedAt.toISOString() : null,
    resolutionNote: record.resolutionNote,
    transactions: record.transactions.map((tx) => ({
      id: tx.id,
      providerTransactionId: tx.providerTransactionId,
      amount: tx.amount,
      transferAt: tx.transferAt.toISOString(),
      status: tx.status,
    })),
    createdAt: record.createdAt.toISOString(),
  };
}
