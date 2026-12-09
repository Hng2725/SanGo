import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Skeleton, Spin } from 'antd';
import { EyeInvisibleOutlined, EyeOutlined, LeftOutlined, RightOutlined } from '@ant-design/icons';
import {
  formatMinute,
  SLOT_MINUTES,
  toVnParts,
  type AvailabilitySlot,
} from '@sango/shared';
import { useMediaQuery } from '@/common/hooks/useMediaQuery';
import {
  useAvailabilityGridContext,
  useGridLanguage,
  type GridDayColumn,
} from './AvailabilityGridContext';
import { computeBookingSpan, type BookingSpanInfo } from './bookingSpan';
import styles from './AvailabilityGrid.module.css';

export interface RenderCellContext {
  day: GridDayColumn;
  isSelected: boolean;
  bookingSpan?: BookingSpanInfo;
}

export interface AvailabilityGridTableProps {
  renderCell: (slot: AvailabilitySlot, ctx: RenderCellContext) => React.ReactNode;
}

interface MouseDrag {
  pointerId: number;
  startX: number;
  scrollLeft: number;
  moved: boolean;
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

export const Table: React.FC<AvailabilityGridTableProps> = ({ renderCell }) => {
  const {
    days,
    rows,
    slotMap,
    mode,
    isFetching,
    hasError,
    isSelected,
    activeMobileDate,
    setActiveMobileDate,
  } = useAvailabilityGridContext();
  const { tx } = useGridLanguage();

  const isMobile = useMediaQuery('(max-width: 767px)');
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const canDrag = !isMobile;
  const visibleDays = isMobile
    ? days.filter((d) => d.date === activeMobileDate)
    : days;
  const displayedDays = visibleDays.length > 0 ? visibleDays : days.slice(0, 1);
  const drag = useRef<MouseDrag | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const suppressClick = useRef(false);
  const [isDragging, setIsDragging] = useState(false);
  const [hidePastRows, setHidePastRows] = useState(false);
  const [scrollState, setScrollState] = useState({ overflow: false, left: false, right: false });

  const currentHourMinute = Math.floor(toVnParts(new Date()).minuteOfDay / 60) * 60;
  const hasTodayColumn = displayedDays.some((d) => d.isToday);

  const allPastRowMinutes = useMemo(() => {
    const pastSet = new Set<number>();
    if (displayedDays.length === 0) return pastSet;
    for (const minute of rows) {
      const everyPast = displayedDays.every((day) => {
        if (day.isClosed) return true;
        const slot = slotMap.get(`${day.date}|${minute}`);
        return !slot || slot.status === 'PAST' || slot.status === 'CLOSED';
      });
      if (everyPast) pastSet.add(minute);
    }
    return pastSet;
  }, [rows, displayedDays, slotMap]);

  const canToggleHidePast =
    allPastRowMinutes.size > 0 && allPastRowMinutes.size < rows.length;
  const visibleRows =
    hidePastRows && canToggleHidePast
      ? rows.filter((minute) => !allPastRowMinutes.has(minute))
      : rows;

  const syncScrollState = useCallback(() => {
    const el = viewportRef.current;
    if (!el || isMobile) {
      setScrollState((prev) =>
        prev.overflow || prev.left || prev.right ? { overflow: false, left: false, right: false } : prev,
      );
      return;
    }
    const maxScroll = el.scrollWidth - el.clientWidth;
    const overflow = maxScroll > 4;
    const left = overflow && el.scrollLeft > 4;
    const right = overflow && el.scrollLeft < maxScroll - 4;
    setScrollState((prev) =>
      prev.overflow === overflow && prev.left === left && prev.right === right
        ? prev
        : { overflow, left, right },
    );
  }, [isMobile]);

  useEffect(() => {
    syncScrollState();
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(syncScrollState);
    observer.observe(el);
    return () => observer.disconnect();
  }, [syncScrollState, displayedDays.length, rows.length]);

  function scrollByColumn(direction: -1 | 1) {
    const el = viewportRef.current;
    if (!el) return;
    el.scrollBy?.({
      left: direction * 220,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
    syncScrollState();
  }

  function startDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (!canDrag || event.pointerType !== 'mouse' || event.button !== 0) return;
    suppressClick.current = false;
    const viewport = event.currentTarget;
    if (viewport.scrollWidth <= viewport.clientWidth) return;
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      scrollLeft: viewport.scrollLeft,
      moved: false,
    };
  }

  function moveDrag(event: React.PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (!active || event.pointerId !== active.pointerId) return;
    const distance = event.clientX - active.startX;
    if (!active.moved) {
      if (Math.abs(distance) < 5) return;
      active.moved = true;
      // Capture only after movement so a click still reaches the slot button.
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setIsDragging(true);
    }
    event.currentTarget.scrollLeft = active.scrollLeft - distance;
  }

  function finishDrag(event: React.PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (!active || event.pointerId !== active.pointerId) return;
    drag.current = null;
    if (active.moved) {
      suppressClick.current = event.type === 'pointerup';
      setIsDragging(false);
    }
  }

  function preventDragClick(event: React.MouseEvent<HTMLDivElement>) {
    if (!suppressClick.current || event.detail === 0) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  if (rows.length === 0) {
    if (hasError) return null;
    if (isFetching) {
      return (
        <div
          className={styles.skeletonGrid}
          role="status"
          aria-label={tx('Đang tải lịch trống', 'Loading availability schedule')}
        >
          {Array.from({ length: 7 }, (_, rowIndex) => (
            <div className={styles.skeletonRow} key={rowIndex}>
              <Skeleton.Input active size="small" className={styles.skeletonTime} />
              <div className={styles.skeletonCells}>
                {Array.from({ length: isMobile ? 1 : 5 }, (_, cellIndex) => (
                  <Skeleton.Button
                    key={cellIndex}
                    active
                    block
                    className={styles.skeletonCell}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      );
    }
    return (
      <div className={styles.empty}>
        {tx(
          'Không có khung giờ hoạt động trong tuần này.',
          'No operating time slots this week.',
        )}
      </div>
    );
  }

  return (
    <Spin spinning={isFetching}>
      {isMobile && (
        <div
          role="group"
          aria-label={tx('Chọn ngày trong tuần', 'Select a day of the week')}
          className={styles.mobileDays}
        >
          {days.map((day) => {
            const active = day.date === activeMobileDate;
            return (
              <button
                key={day.date}
                type="button"
                className={styles.dayChip}
                aria-pressed={active}
                aria-current={day.isToday ? 'date' : undefined}
                onClick={() => setActiveMobileDate(day.date)}
              >
                {day.dayLabel} ({day.shortDateLabel})
              </button>
            );
          })}
        </div>
      )}

      {((!isMobile && scrollState.overflow) || canToggleHidePast) && (
        <div className={styles.tableMetaBar}>
          {canToggleHidePast ? (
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
          ) : (
            <span />
          )}

          {!isMobile && scrollState.overflow && (
            <div className={styles.scrollHintInline}>
              <span>
                {tx(
                  'Kéo ngang hoặc dùng mũi tên để xem đủ 7 ngày',
                  'Drag horizontally or use arrows for all 7 days',
                )}
              </span>
              <span className={styles.scrollHintButtons}>
                <Button
                  size="middle"
                  icon={<LeftOutlined aria-hidden="true" />}
                  disabled={!scrollState.left}
                  aria-label={tx('Cuộn sang trái', 'Scroll left')}
                  onClick={() => scrollByColumn(-1)}
                />
                <Button
                  size="middle"
                  icon={<RightOutlined aria-hidden="true" />}
                  disabled={!scrollState.right}
                  aria-label={tx('Cuộn sang phải', 'Scroll right')}
                  onClick={() => scrollByColumn(1)}
                />
              </span>
            </div>
          )}
        </div>
      )}

      <div className={styles.viewportWrap}>
        <div
          ref={viewportRef}
          className={styles.viewport}
          data-draggable={canDrag}
          data-dragging={isDragging}
          role="region"
          aria-label={
            mode === 'customer'
              ? tx('Lịch đặt sân theo tuần', 'Weekly booking schedule')
              : tx('Lịch sân theo tuần', 'Weekly court schedule')
          }
          tabIndex={scrollState.overflow ? 0 : undefined}
          onScroll={syncScrollState}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onLostPointerCapture={finishDrag}
          onPointerLeave={(event) => {
            if (!drag.current?.moved) finishDrag(event);
          }}
          onClickCapture={preventDragClick}
        >
          <table className={styles.table} data-mobile={isMobile}>
            <thead>
              <tr>
                <th scope="col" className={styles.timeColumn}>
                  {tx('Khung giờ', 'Time')}
                </th>
                {displayedDays.map((day) => (
                  <th
                    key={day.date}
                    scope="col"
                    className={styles.dayColumn}
                    aria-current={day.isToday ? 'date' : undefined}
                  >
                    <span className={styles.dayLabel}>{day.dayLabel}</span>
                    <span className={styles.dayDate}>{day.shortDateLabel}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((minute, rowIndex) => {
                const startLabel = formatMinute(minute);
                const endLabel = formatMinute(minute + SLOT_MINUTES);
                const isNowRow = hasTodayColumn && minute === currentHourMinute;
                return (
                  <tr key={minute} data-current-row={isNowRow ? 'true' : undefined}>
                    <th scope="row" className={styles.timeColumn}>
                      <span className={styles.timeRange}>
                        <span>{startLabel}</span>
                        <span className={styles.timeEnd}>– {endLabel}</span>
                        {isNowRow && (
                          <span className={styles.nowTag}>{tx('Hiện tại', 'Now')}</span>
                        )}
                      </span>
                    </th>
                    {displayedDays.map((day) => {
                      const key = `${day.date}|${minute}`;
                      const slot =
                        day.isClosed
                          ? makeClosedSlot(day.date, minute)
                          : (slotMap.get(key) ?? makeClosedSlot(day.date, minute));
                      const selected = isSelected(slot, day);
                      const isCurrentHourCell = day.isToday && minute === currentHourMinute;
                      const bookingSpan =
                        mode === 'owner'
                          ? computeBookingSpan(visibleRows, rowIndex, (m) =>
                              day.isClosed ? undefined : slotMap.get(`${day.date}|${m}`),
                            )
                          : undefined;
                      return (
                        <td
                          key={key}
                          className={styles.slotColumn}
                          data-current-hour={isCurrentHourCell ? 'true' : undefined}
                        >
                          {renderCell(slot, { day, isSelected: selected, bookingSpan })}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Spin>
  );
};
