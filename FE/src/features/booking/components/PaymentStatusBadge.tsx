import type { PaymentStatusDto } from '@sango/shared';
import {
  useLanguage,
  type Language,
  type LanguageValue,
} from '@/common/contexts/LanguageContext';
import { StatusDot } from '@/components/feedback/StatusDot';
import { paymentApi, useGetPaymentStatusQuery } from '../api/paymentApi';

const FALLBACK_LANGUAGE: Pick<LanguageValue, 'language' | 'tx'> = {
  language: 'vi' as Language,
  tx: (viText) => viText,
};

function useOptionalLanguage(): Pick<LanguageValue, 'language' | 'tx'> {
  try {
    return useLanguage();
  } catch {
    return FALLBACK_LANGUAGE;
  }
}

const tones = {
  MANUAL: 'muted',
  PENDING: 'warning',
  PAID: 'success',
  REVIEW: 'warning',
  EXPIRED: 'error',
} as const;

export function PaymentStatusBadge({ status }: { status: PaymentStatusDto['status'] }) {
  const { tx } = useOptionalLanguage();
  const labels: Record<PaymentStatusDto['status'], string> = {
    MANUAL: tx('Chờ chủ sân đối soát', 'Awaiting owner verification'),
    PENDING: tx('Đang chờ xác nhận thanh toán', 'Awaiting payment confirmation'),
    PAID: tx('Đã thanh toán', 'Paid'),
    REVIEW: tx('Giao dịch cần đối soát', 'Needs verification'),
    EXPIRED: tx('Đã hết hạn chuyển khoản', 'Transfer expired'),
  };
  return <StatusDot label={labels[status]} tone={tones[status]} />;
}

export function CustomerPaymentStatus({ payment }: { payment: PaymentStatusDto }) {
  const { data: cached } = paymentApi.endpoints.getPaymentStatus.useQueryState(payment.code);
  const currentStatus = cached?.status ?? payment.status;
  const shouldPoll = payment.status === 'PENDING' && currentStatus === 'PENDING';
  const { currentData } = useGetPaymentStatusQuery(payment.code, {
    skip: payment.status !== 'PENDING',
    pollingInterval: shouldPoll ? 8000 : 0,
    skipPollingIfUnfocused: true,
  });
  return <PaymentStatusBadge status={currentData?.status ?? payment.status} />;
}
