import { useMemo, useState } from 'react';
import { Button, DatePicker, Skeleton, Space, Spin, Tooltip } from 'antd';
import { EyeInvisibleOutlined, EyeOutlined, LeftOutlined, RightOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  addDaysToDateStr,
  formatMinute,
  SLOT_MINUTES,
  toVnParts,
  type AvailabilitySlot,
  type BookingStatus,
  type CourtSummaryDto,
  type VenueDayAvailabilityDto,
} from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useMediaQuery } from '@/common/hooks/useMediaQuery';
import { getBookingStatusLabel, getSlotStatusLabel, getWeekdayLabel } from '@/common/i18n/labels';
import { formatDate } from '@/common/utils/format';
import { SportIcon } from '@/components/icons/SportIcon';
import { computeBookingSpan, OwnerSlotCell } from '@/features/availability';
import gridStyles from '@/features/availability/components/AvailabilityGrid/AvailabilityGrid.module.css';
import { matchesBookingSearch } from '../utils/scheduleMetrics';
import styles from './VenueDayScheduleGrid.module.css';

interface VenueDayScheduleGridProps {
  data?: VenueDayAvailabilityDto;
  date: string;
  isFetching: boolean;
  hasError: boolean;
  highlightPendingOnly: boolean;
  normalizedSearch?: string;
  onDateChange: (nextDate: string) => void;
  onSlotClick: (slot: AvailabilitySlot) => void;
  onAvailableSlotClick?: (slot: AvailabilitySlot, court: CourtSummaryDto) => void;
}

function makeClosedSlot(dateStr: string, minuteOfDay: number): AvailabilitySlot {
  return {
    startAt: `${dateStr}T${formatMinute(minuteOfDay)}:00`,
    endAt: `${dateStr}T${formatMinute(minuteOfDay + SLOT_MINUTES)}:00`,
    minuteOfDay,
    status: 'CLOSED',
    price: null,
    label: null,
  };
}

interface LegendItem {
  key: string;
  label: string;
  status: AvailabilitySlot['status'];
  bookingStatus?: BookingStatus;
}

export function VenueDayScheduleGrid({
  data,
  date,
  isFetching,
  hasError,
  highlightPendingOnly,
  normalizedSearch = '',
  onDateChange,
  onSlotClick,
  onAvailableSlotClick,
}: VenueDayScheduleGridProps) {
  const { language, tx } = useLanguage();
  const compact = useMediaQuery('(max-width: 575px)');
  const [hidePastRows, setHidePastRows] = useState(false);
  const nowParts = toVnParts(new Date());
  const todayStr = nowParts.dateStr;
  const currentHourMinute = Math.floor(nowParts.minuteOfDay / 60) * 60;
  const isToday = date === todayStr;

  const dayHeading = useMemo(() => {
    const [y, m, d] = date.split('-').map(Number);
    const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return `${getWeekdayLabel(utcDay, language, 'full')}, ${formatDate(date)}`;
  }, [date, language]);

  const { rows, courtMaps, courtBookingCounts } = useMemo(() => {
    const minuteSet = new Set<number>();
    const maps = new Map<string, Map<number, AvailabilitySlot>>();
    const counts = new Map<string, number>();

    for (const entry of data?.courts ?? []) {
      const slotByMinute = new Map<number, AvailabilitySlot>();
      const uniqueBookings = new Set<string>();
      for (const slot of entry.slots) {
        minuteSet.add(slot.minuteOfDay);
        slotByMinute.set(slot.minuteOfDay, slot);
        if (slot.status === 'BOOKED' && slot.booking) {
          uniqueBookings.add(slot.booking.id);
        }
      }
      maps.set(entry.court.id, slotByMinute);
      counts.set(entry.court.id, uniqueBookings.size);
    }

    return {
      rows: Array.from(minuteSet).sort((a, b) => a - b),
      courtMaps: maps,
      courtBookingCounts: counts,
    };
  }, [data]);

  const allPastRowMinutes = useMemo(() => {
    const pastSet = new Set<number>();
    const courts = data?.courts ?? [];
    if (courts.length === 0) return pastSet;
    for (const minute of rows) {
      const everyPast = courts.every(({ court }) => {
        const slot = courtMaps.get(court.id)?.get(minute);
        return !slot || slot.status === 'PAST' || slot.status === 'CLOSED';
      });
      if (everyPast) pastSet.add(minute);
    }
    return pastSet;
  }, [rows, data?.courts, courtMaps]);

  const canToggleHidePast =
    allPastRowMinutes.size > 0 && allPastRowMinutes.size < rows.length;
  const visibleRows =
    hidePastRows && canToggleHidePast
      ? rows.filter((minute) => !allPastRowMinutes.has(minute))
      : rows;

  const legendItems: LegendItem[] = [
    { key: 'available', label: tx('Trống', getSlotStatusLabel('AVAILABLE', 'en')), status: 'AVAILABLE' },
    { key: 'pending', label: getBookingStatusLabel('PENDING', language), status: 'BOOKED', bookingStatus: 'PENDING' },
    { key: 'confirmed', label: getBookingStatusLabel('CONFIRMED', language), status: 'BOOKED', bookingStatus: 'CONFIRMED' },
    { key: 'completed', label: getBookingStatusLabel('COMPLETED', language), status: 'BOOKED', bookingStatus: 'COMPLETED' },
    { key: 'held', label: tx('Đang giữ chỗ', getSlotStatusLabel('HELD', 'en')), status: 'HELD' },
    { key: 'maintenance', label: tx('Bảo trì', getSlotStatusLabel('MAINTENANCE', 'en')), status: 'MAINTENANCE' },
    { key: 'past', label: tx('Đã qua / Nghỉ', 'Past / Closed'), status: 'PAST' },
  ];

  const prevLabel = tx('Ngày trước', 'Previous day');
  const nextLabel = tx('Ngày sau', 'Next day');

  return (
    <div>
      <div className={gridStyles.toolbar}>
        <div className={gridStyles.weekNav}>
          <Space.Compact className={gridStyles.weekNavGroup} size={compact ? 'large' : 'middle'}>
            <Tooltip title={compact ? prevLabel : undefined}>
              <Button
                icon={<LeftOutlined aria-hidden="true" />}
                onClick={() => onDateChange(addDaysToDateStr(date, -1))}
                aria-label={prevLabel}
              >
                {!compact && prevLabel}
              </Button>
            </Tooltip>
            <Button
              className={gridStyles.todayButton}
              onClick={() => onDateChange(todayStr)}
              aria-pressed={isToday}
            >
              {tx('Hôm nay', 'Today')}
            </Button>
            <Tooltip title={compact ? nextLabel : undefined}>
              <Button
                onClick={() => onDateChange(addDaysToDateStr(date, 1))}
                aria-label={nextLabel}
              >
                {!compact && `${nextLabel} `}
                <RightOutlined aria-hidden="true" />
              </Button>
            </Tooltip>
          </Space.Compact>

          <div className={gridStyles.weekJump}>
            <span className={gridStyles.weekRange}>{dayHeading}</span>
            <DatePicker
              size={compact ? 'large' : 'middle'}
              format="DD/MM/YYYY"
              allowClear={false}
              value={dayjs(date)}
              aria-label={tx('Chọn ngày xem lịch tất cả sân', 'Pick a date for all courts')}
              onChange={(picked) => {
                if (picked) onDateChange(picked.format('YYYY-MM-DD'));
              }}
              className={gridStyles.weekDatePicker}
            />
          </div>
        </div>

        <div className={gridStyles.legend}>
          {legendItems.map((item) => (
            <span key={item.key} className={gridStyles.legendItem}>
              <span
                className={`${gridStyles.slotTone} ${gridStyles.legendMarker} ${gridStyles.ownerSlot}`}
                data-status={item.status}
                data-booking-status={item.bookingStatus}
                aria-hidden
              />
              <span>{item.label}</span>
            </span>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        hasError ? null : isFetching ? (
          <div
            className={gridStyles.skeletonGrid}
            role="status"
            aria-label={tx('Đang tải lịch ngày', 'Loading daily schedule')}
          >
            {Array.from({ length: 7 }, (_, rowIndex) => (
              <div className={gridStyles.skeletonRow} key={rowIndex}>
                <Skeleton.Input active size="small" className={gridStyles.skeletonTime} />
                <div className={gridStyles.skeletonCells}>
                  {Array.from({ length: 4 }, (_, cellIndex) => (
                    <Skeleton.Button
                      key={cellIndex}
                      active
                      block
                      className={gridStyles.skeletonCell}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className={gridStyles.empty}>
            {tx(
              'Cụm sân nghỉ hoạt động hoặc chưa có khung giờ trong ngày này.',
              'This venue is closed or has no operating time slots on this date.',
            )}
          </div>
        )
      ) : (
        <Spin spinning={isFetching}>
          {canToggleHidePast && (
            <div className={gridStyles.tableMetaBar}>
              <Button
                size="small"
                type={hidePastRows ? 'primary' : 'default'}
                icon={
                  hidePastRows ? (
                    <EyeOutlined aria-hidden="true" />
                  ) : (
                    <EyeInvisibleOutlined aria-hidden="true" />
                  )
                }
                aria-pressed={hidePastRows}
                onClick={() => setHidePastRows((prev) => !prev)}
              >
                {hidePastRows
                  ? tx(
                      `Hiện lại ${allPastRowMinutes.size} khung đã qua`,
                      `Show ${allPastRowMinutes.size} past slots`,
                    )
                  : tx(
                      `Ẩn ${allPastRowMinutes.size} khung đã qua`,
                      `Hide ${allPastRowMinutes.size} past slots`,
                    )}
              </Button>
            </div>
          )}
          <div
            className={gridStyles.viewport}
            role="region"
            aria-label={tx('Lịch tất cả sân theo ngày', 'All courts daily schedule')}
          >
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col" className={gridStyles.timeColumn}>
                    {tx('Khung giờ', 'Time')}
                  </th>
                  {(data?.courts ?? []).map(({ court }) => {
                    const count = courtBookingCounts.get(court.id) ?? 0;
                    return (
                      <th key={court.id} scope="col" className={styles.courtColumn}>
                        <span className={styles.courtTitle}>
                          <SportIcon sport={court.sport} size={15} decorative />
                          <span>{court.name}</span>
                        </span>
                        <span className={styles.courtSub}>
                          {tx(
                            `${count} đơn`,
                            count === 1 ? '1 booking' : `${count} bookings`,
                          )}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((minute, rowIndex) => {
                  const startLabel = formatMinute(minute);
                  const endLabel = formatMinute(minute + SLOT_MINUTES);
                  const isNowRow = isToday && minute === currentHourMinute;
                  return (
                    <tr key={minute} data-current-row={isNowRow ? 'true' : undefined}>
                      <th scope="row" className={gridStyles.timeColumn}>
                        <span className={gridStyles.timeRange}>
                          <span>{startLabel}</span>
                          <span className={gridStyles.timeEnd}>– {endLabel}</span>
                          {isNowRow && (
                            <span className={gridStyles.nowTag}>{tx('Hiện tại', 'Now')}</span>
                          )}
                        </span>
                      </th>
                      {(data?.courts ?? []).map(({ court }) => {
                        const slot =
                          courtMaps.get(court.id)?.get(minute) ?? makeClosedSlot(date, minute);
                        const isPending =
                          slot.status === 'BOOKED' && slot.booking?.status === 'PENDING';
                        const hasSearch = normalizedSearch.length > 0;
                        const matchesSearch =
                          hasSearch && matchesBookingSearch(slot, normalizedSearch);
                        const dimmed =
                          (highlightPendingOnly && !isPending) || (hasSearch && !matchesSearch);
                        const bookingSpan = computeBookingSpan(visibleRows, rowIndex, (m) =>
                          courtMaps.get(court.id)?.get(m),
                        );
                        return (
                          <td
                            key={`${court.id}|${minute}`}
                            className={gridStyles.slotColumn}
                            data-current-hour={isNowRow ? 'true' : undefined}
                          >
                            <OwnerSlotCell
                              slot={slot}
                              dayLabel={court.name}
                              spanPosition={bookingSpan?.position}
                              spanHours={bookingSpan?.hours}
                              dimmed={dimmed}
                              highlighted={matchesSearch}
                              allowAvailableClick={Boolean(onAvailableSlotClick)}
                              onClick={(clickedSlot) => {
                                if (clickedSlot.status === 'BOOKED') {
                                  onSlotClick(clickedSlot);
                                } else if (clickedSlot.status === 'AVAILABLE') {
                                  onAvailableSlotClick?.(clickedSlot, court);
                                }
                              }}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Spin>
      )}
    </div>
  );
}
