import React from 'react';
import { formatMinute, type AvailabilitySlot } from '@sango/shared';
import { getSlotStatusLabel } from '@/common/i18n/labels';
import { formatCurrency } from '@/common/utils/format';
import { useGridLanguage } from './AvailabilityGridContext';
import styles from './AvailabilityGrid.module.css';

export interface SlotCellProps {
  slot: AvailabilitySlot;
  selected: boolean;
  dayLabel?: string;
  onClick?: (slot: AvailabilitySlot) => void;
}

const STATUS_LABELS_VI: Record<AvailabilitySlot['status'], string> = {
  AVAILABLE: 'Trống',
  BOOKED: 'Đã đặt',
  MAINTENANCE: 'Bảo trì',
  HELD: 'Đang giữ',
  HELD_BY_ME: 'Giữ bởi bạn',
  PAST: 'Đã qua',
  CLOSED: 'Nghỉ',
};

// React.memo giúp chỉ re-render đúng ô thay đổi trạng thái selected thay vì cả 7x16 ô trong lưới
export const SlotCell = React.memo<SlotCellProps>(function SlotCell({
  slot,
  selected,
  dayLabel,
  onClick,
}) {
  const { language, tx } = useGridLanguage();
  const isInteractive = slot.status === 'AVAILABLE' || slot.status === 'HELD_BY_ME';

  const handleClick = () => {
    if (!isInteractive || !onClick) return;
    onClick(slot);
  };

  const timeText = formatMinute(slot.minuteOfDay);
  const priceText = slot.price !== null ? formatCurrency(slot.price) : '';
  const statusLabel =
    language === 'en' ? getSlotStatusLabel(slot.status, language) : STATUS_LABELS_VI[slot.status];
  const dayPrefix = dayLabel ? `${dayLabel}, ` : '';

  return (
    <button
      type="button"
      disabled={!isInteractive}
      onClick={handleClick}
      aria-pressed={isInteractive ? selected : undefined}
      aria-label={tx(
        `${dayPrefix}Khung ${timeText} - ${statusLabel}${priceText ? ` - ${priceText}` : ''}`,
        `${dayPrefix}Slot ${timeText} - ${statusLabel}${priceText ? ` - ${priceText}` : ''}`,
      )}
      data-testid={`slot-cell-${slot.startAt || slot.minuteOfDay}`}
      data-status={slot.status}
      data-selected={selected ? 'true' : 'false'}
      className={`${styles.slotTone} ${styles.slotCell}`}
    >
      {slot.status === 'AVAILABLE' || slot.status === 'HELD_BY_ME' ? (
        <>
          <span className={styles.slotPrice}>
            {priceText || tx('Trống', getSlotStatusLabel('AVAILABLE', 'en'))}
          </span>
          {slot.label && <span className={styles.slotNote}>{slot.label}</span>}
          {slot.status === 'HELD_BY_ME' && !selected && (
            <span className={styles.slotNote}>
              {tx('Giữ bởi bạn', getSlotStatusLabel('HELD_BY_ME', 'en'))}
            </span>
          )}
        </>
      ) : (
        <span>{statusLabel}</span>
      )}
    </button>
  );
});
