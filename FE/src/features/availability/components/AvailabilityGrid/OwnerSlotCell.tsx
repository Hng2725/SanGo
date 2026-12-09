import React from 'react';
import { Tooltip } from 'antd';
import { formatMinute, type AvailabilitySlot } from '@sango/shared';
import { getBookingStatusLabel, getSlotStatusLabel } from '@/common/i18n/labels';
import { formatCurrency } from '@/common/utils/format';
import { useGridLanguage } from './AvailabilityGridContext';
import type { BookingSpanPosition } from './bookingSpan';
import styles from './AvailabilityGrid.module.css';

export interface OwnerSlotCellProps {
  slot: AvailabilitySlot;
  selected?: boolean;
  dimmed?: boolean;
  highlighted?: boolean;
  allowAvailableClick?: boolean;
  dayLabel?: string;
  spanPosition?: BookingSpanPosition;
  spanHours?: number;
  onClick?: (slot: AvailabilitySlot) => void;
}

const STATUS_LABELS_VI: Record<AvailabilitySlot['status'], string> = {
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
  dimmed = false,
  highlighted = false,
  allowAvailableClick = false,
  dayLabel,
  spanPosition = 'single',
  spanHours = 1,
  onClick,
}) {
  const { language, tx } = useGridLanguage();
  const booking = slot.status === 'BOOKED' ? slot.booking : undefined;
  const statusLabel =
    language === 'en'
      ? getSlotStatusLabel(slot.status === 'HELD_BY_ME' ? 'HELD' : slot.status, language)
      : STATUS_LABELS_VI[slot.status];
  const isAvailable = slot.status === 'AVAILABLE';
  const canClickAvailable = isAvailable && allowAvailableClick && Boolean(onClick);
  const canClick = Boolean((booking && onClick) || canClickAvailable);
  const label = booking?.customerName ?? statusLabel;
  const price = isAvailable && slot.price !== null ? formatCurrency(slot.price) : null;
  const detail = booking ? getBookingStatusLabel(booking.status, language) : price;
  const timeText = formatMinute(slot.minuteOfDay);
  const dayPrefix = dayLabel ? `${dayLabel}, ` : '';
  const isContinuation = Boolean(booking) && (spanPosition === 'middle' || spanPosition === 'end');
  const durationBadge =
    booking && spanPosition === 'start' && spanHours > 1
      ? tx(`${spanHours}g`, `${spanHours}h`)
      : null;

  const button = (
    <button
      type="button"
      disabled={!canClick}
      onClick={() => onClick?.(slot)}
      data-testid={`owner-slot-cell-${slot.startAt || slot.minuteOfDay}`}
      data-status={slot.status}
      data-booking-status={booking?.status}
      data-selected={selected}
      data-dimmed={dimmed ? 'true' : undefined}
      data-highlighted={highlighted ? 'true' : undefined}
      data-span={booking && spanPosition !== 'single' ? spanPosition : undefined}
      aria-label={tx(
        `${dayPrefix}Khung ${timeText} - ${label}${detail ? ` - ${detail}` : ''}`,
        `${dayPrefix}Slot ${timeText} - ${label}${detail ? ` - ${detail}` : ''}`,
      )}
      className={`${styles.slotTone} ${styles.slotCell} ${styles.ownerSlot}`}
    >
      {isAvailable ? (
        <span className={styles.ownerAvailablePrice}>{price ?? statusLabel}</span>
      ) : isContinuation ? (
        <span className={styles.ownerSpanContinuation}>
          {spanPosition === 'end' ? booking?.code : tx('Tiếp nối', 'Continues')}
        </span>
      ) : (
        <>
          <span className={styles.ownerHeaderRow}>
            <span className={styles.ownerSlotLabel}>{label}</span>
            {durationBadge && <span className={styles.ownerDurationBadge}>{durationBadge}</span>}
          </span>
          {detail && <span className={styles.slotNote}>{detail}</span>}
        </>
      )}
    </button>
  );

  if (canClickAvailable) {
    return (
      <Tooltip
        title={tx(
          'Bấm để tạo đơn khách vãng lai hoặc khóa bảo trì',
          'Click to create a walk-in booking or lock maintenance',
        )}
      >
        {button}
      </Tooltip>
    );
  }

  if (!booking) return button;

  const hoursNote =
    spanHours > 1
      ? tx(` (${spanHours} giờ liên tiếp)`, ` (${spanHours} consecutive hrs)`)
      : '';

  return (
    <Tooltip title={`${booking.customerName} (${booking.code}) — ${detail ?? ''}${hoursNote}`}>
      {button}
    </Tooltip>
  );
});
