import React from 'react';
import type { AvailabilitySlot, BookingStatus } from '@sango/shared';
import { getBookingStatusLabel, getSlotStatusLabel } from '@/common/i18n/labels';
import { useAvailabilityGridContext, useGridLanguage } from './AvailabilityGridContext';
import styles from './AvailabilityGrid.module.css';

interface LegendItem {
  key: string;
  label: string;
  status: AvailabilitySlot['status'];
  bookingStatus?: BookingStatus;
  selected?: boolean;
}

export const Legend: React.FC = () => {
  const { mode } = useAvailabilityGridContext();
  const { language, tx } = useGridLanguage();

  const items: LegendItem[] =
    mode === 'owner'
      ? [
          {
            key: 'available',
            label: tx('Trống', getSlotStatusLabel('AVAILABLE', 'en')),
            status: 'AVAILABLE',
          },
          {
            key: 'pending',
            label: getBookingStatusLabel('PENDING', language),
            status: 'BOOKED',
            bookingStatus: 'PENDING',
          },
          {
            key: 'confirmed',
            label: getBookingStatusLabel('CONFIRMED', language),
            status: 'BOOKED',
            bookingStatus: 'CONFIRMED',
          },
          {
            key: 'completed',
            label: getBookingStatusLabel('COMPLETED', language),
            status: 'BOOKED',
            bookingStatus: 'COMPLETED',
          },
          {
            key: 'held',
            label: tx('Đang giữ chỗ', getSlotStatusLabel('HELD', 'en')),
            status: 'HELD',
          },
          {
            key: 'maintenance',
            label: tx('Bảo trì', getSlotStatusLabel('MAINTENANCE', 'en')),
            status: 'MAINTENANCE',
          },
          {
            key: 'past',
            label: tx('Đã qua / Nghỉ', 'Past / Closed'),
            status: 'PAST',
          },
        ]
      : [
          {
            key: 'available',
            label: tx('Trống', getSlotStatusLabel('AVAILABLE', 'en')),
            status: 'AVAILABLE',
          },
          {
            key: 'selected',
            label: tx('Đang chọn', 'Selected'),
            status: 'AVAILABLE',
            selected: true,
          },
          {
            key: 'held-by-me',
            label: tx('Của bạn (giữ chỗ)', 'Yours (on hold)'),
            status: 'HELD_BY_ME',
          },
          {
            key: 'held',
            label: tx('Đang giữ', getSlotStatusLabel('HELD', 'en')),
            status: 'HELD',
          },
          {
            key: 'booked',
            label: tx('Đã đặt', getSlotStatusLabel('BOOKED', 'en')),
            status: 'BOOKED',
          },
          {
            key: 'maintenance',
            label: tx('Bảo trì', getSlotStatusLabel('MAINTENANCE', 'en')),
            status: 'MAINTENANCE',
          },
          {
            key: 'past',
            label: tx('Đã qua / Nghỉ', 'Past / Closed'),
            status: 'PAST',
          },
        ];

  return (
    <div className={styles.legend}>
      {items.map((item) => (
        <span key={item.key} className={styles.legendItem}>
          <span
            className={`${styles.slotTone} ${styles.legendMarker}${mode === 'owner' ? ` ${styles.ownerSlot}` : ''}`}
            data-status={item.status}
            data-booking-status={item.bookingStatus}
            data-selected={item.selected}
            aria-hidden
          />
          <span>{item.label}</span>
        </span>
      ))}
    </div>
  );
};
