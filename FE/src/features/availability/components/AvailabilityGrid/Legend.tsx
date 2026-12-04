import React from 'react';
import { Space, Typography } from 'antd';
import type { AvailabilitySlot, BookingStatus } from '@sango/shared';
import { useAvailabilityGridContext } from './AvailabilityGridContext';
import styles from './AvailabilityGrid.module.css';

interface LegendItem {
  label: string;
  status: AvailabilitySlot['status'];
  bookingStatus?: BookingStatus;
  selected?: boolean;
}

const CUSTOMER_ITEMS: LegendItem[] = [
  { label: 'Trống', status: 'AVAILABLE' },
  { label: 'Đang chọn', status: 'AVAILABLE', selected: true },
  { label: 'Của bạn (giữ chỗ)', status: 'HELD_BY_ME' },
  { label: 'Đang giữ', status: 'HELD' },
  { label: 'Đã đặt', status: 'BOOKED' },
  { label: 'Bảo trì', status: 'MAINTENANCE' },
  { label: 'Đã qua / Nghỉ', status: 'PAST' },
];

const OWNER_ITEMS: LegendItem[] = [
  { label: 'Trống', status: 'AVAILABLE' },
  { label: 'Chờ xác nhận', status: 'BOOKED', bookingStatus: 'PENDING' },
  { label: 'Đã xác nhận', status: 'BOOKED', bookingStatus: 'CONFIRMED' },
  { label: 'Hoàn thành', status: 'BOOKED', bookingStatus: 'COMPLETED' },
  { label: 'Đang giữ chỗ', status: 'HELD' },
  { label: 'Bảo trì', status: 'MAINTENANCE' },
  { label: 'Đã qua / Nghỉ', status: 'PAST' },
];

export const Legend: React.FC = () => {
  const { mode } = useAvailabilityGridContext();
  const items = mode === 'owner' ? OWNER_ITEMS : CUSTOMER_ITEMS;

  return (
    <Space wrap size={[12, 6]}>
      {items.map((item) => (
        <Space key={item.label} size={6} align="center">
          <span
            className={`${styles.slotTone} ${styles.legendMarker}`}
            data-status={item.status}
            data-booking-status={item.bookingStatus}
            data-selected={item.selected}
            aria-hidden
          />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {item.label}
          </Typography.Text>
        </Space>
      ))}
    </Space>
  );
};
