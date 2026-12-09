import type { PaymentStatusDto } from '@sango/shared';
import { StatusDot } from '@/components/feedback/StatusDot';
import { useGetPaymentStatusQuery } from '../api/paymentApi';

const states = {
  MANUAL: { label: 'Chờ chủ sân đối soát', tone: 'muted' },
  PENDING: { label: 'Đang chờ xác nhận thanh toán', tone: 'warning' },
  PAID: { label: 'Đã thanh toán', tone: 'success' },
  REVIEW: { label: 'Giao dịch cần đối soát', tone: 'warning' },
  EXPIRED: { label: 'Đã hết hạn chuyển khoản', tone: 'error' },
} as const;

export function PaymentStatusBadge({ status }: { status: PaymentStatusDto['status'] }) {
  return <StatusDot {...states[status]} />;
}

export function CustomerPaymentStatus({ payment }: { payment: PaymentStatusDto }) {
  const needsUpdates = payment.status === 'PENDING' || payment.status === 'EXPIRED';
  const { currentData } = useGetPaymentStatusQuery(payment.code, {
    skip: !needsUpdates,
    pollingInterval: 8000,
  });
  return <PaymentStatusBadge status={currentData?.status ?? payment.status} />;
}
