import React from 'react';
import {
  BOOKING_STATUS_LABELS,
  formatMinute,
  type AvailabilitySlot,
} from '@sango/shared';
import { formatCurrency } from '@/common/utils/format';
import styles from './AvailabilityGrid.module.css';

export interface OwnerSlotCellProps {
  slot: AvailabilitySlot;
  selected?: boolean;
  onClick?: (slot: AvailabilitySlot) => void;
}

const STATUS_LABELS: Record<AvailabilitySlot['status'], string> = {
  AVAILABLE: 'Trống',
  BOOKED: 'Đã đặt',
  MAINTENANCE: 'Bảo trì',
  HELD: 'Đang giữ chỗ',
  HELD_BY_ME: 'Đang giữ chỗ',
  PAST: 'Đã qua',
  CLOSED: 'Nghỉ',
};

// React.memo giúp tối ưu hiệu năng render lưới tuần của chủ sân
export const OwnerSlotCell = React.memo<OwnerSlotCellProps>(function OwnerSlotCell({
  slot,
  selected = false,
  onClick,
}) {
  const booking = slot.status === 'BOOKED' ? slot.booking : undefined;
  const label = booking?.customerName ?? STATUS_LABELS[slot.status];
  const price = slot.status === 'AVAILABLE' && slot.price !== null
    ? formatCurrency(slot.price)
    : null;
  const detail = booking ? BOOKING_STATUS_LABELS[booking.status] : price;

  return (
    <button
      type="button"
      disabled={!booking || !onClick}
      onClick={() => onClick?.(slot)}
      data-testid={`owner-slot-cell-${slot.startAt || slot.minuteOfDay}`}
      data-status={slot.status}
      data-booking-status={booking?.status}
      data-selected={selected}
      aria-label={`Khung ${formatMinute(slot.minuteOfDay)} - ${label}${detail ? ` - ${detail}` : ''}`}
      className={`${styles.slotTone} ${styles.slotCell} ${styles.ownerSlot}`}
    >
      <span className={styles.ownerSlotLabel}>{label}</span>
      {detail && <span className={styles.slotNote}>{detail}</span>}
    </button>
  );
});
