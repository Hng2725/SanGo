import { StatusDot } from '@/components/feedback/StatusDot';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { getBookingStatusLabel } from '@/common/i18n/labels';
import type { BookingStatus } from '@sango/shared';

const tones: Record<BookingStatus, 'warning' | 'success' | 'muted' | 'error'> = {
  PENDING: 'warning',
  CONFIRMED: 'success',
  COMPLETED: 'success',
  CANCELLED: 'muted',
  REJECTED: 'error',
};

interface BookingStatusBadgeProps {
  status: BookingStatus;
}

export function BookingStatusBadge({ status }: BookingStatusBadgeProps) {
  const { language } = useLanguage();
  return <StatusDot label={getBookingStatusLabel(status, language)} tone={tones[status]} />;
}
