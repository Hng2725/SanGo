import { StatusDot } from '@/components/feedback/StatusDot';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { getBookingStatusLabel } from '@/common/i18n/labels';
import type { BookingStatus } from '@sango/shared';

const tones: Record<BookingStatus, 'warning' | 'success' | 'muted' | 'error'> = {
  PENDING: 'warning',
  CONFIRMED: 'success',
  COMPLETED: 'success',
  NO_SHOW: 'error',
  CANCELLED: 'muted',
  REJECTED: 'error',
};

interface BookingStatusBadgeProps {
  status: BookingStatus;
}

export function BookingStatusBadge({ status }: BookingStatusBadgeProps) {
  const { language, tx } = useLanguage();
  const label =
    status === 'NO_SHOW'
      ? tx('Không đến sân', 'No-show')
      : getBookingStatusLabel(status, language);
  return <StatusDot label={label} tone={tones[status]} />;
}
