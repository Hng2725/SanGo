import React, { useRef, useState } from 'react';
import { Grid, Spin } from 'antd';
import {
  formatMinute,
  SLOT_MINUTES,
  type AvailabilitySlot,
} from '@sango/shared';
import {
  useAvailabilityGridContext,
  type GridDayColumn,
} from './AvailabilityGridContext';
import styles from './AvailabilityGrid.module.css';

export interface RenderCellContext {
  day: GridDayColumn;
  isSelected: boolean;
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
    isSelected,
    activeMobileDate,
    setActiveMobileDate,
  } = useAvailabilityGridContext();

  const screens = Grid.useBreakpoint();
  const isMobile = (screens.xs || screens.sm) && screens.md === false;
  const canDrag = !isMobile;
  const visibleDays = isMobile
    ? days.filter((d) => d.date === activeMobileDate)
    : days;
  const displayedDays = visibleDays.length > 0 ? visibleDays : days.slice(0, 1);
  const drag = useRef<MouseDrag | null>(null);
  const suppressClick = useRef(false);
  const [isDragging, setIsDragging] = useState(false);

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
    return (
      <div className={styles.empty}>
        Không có khung giờ hoạt động trong tuần này.
      </div>
    );
  }

  return (
    <Spin spinning={isFetching}>
      {isMobile && (
        <div role="group" aria-label="Chọn ngày trong tuần" className={styles.mobileDays}>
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

      <div
        className={styles.viewport}
        data-draggable={canDrag}
        data-dragging={isDragging}
        role="region"
        aria-label={mode === 'customer' ? 'Lịch đặt sân theo tuần' : 'Lịch sân theo tuần'}
        tabIndex={0}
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
                Khung giờ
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
            {rows.map((minute) => {
              const rangeLabel = `${formatMinute(minute)} – ${formatMinute(minute + SLOT_MINUTES)}`;
              return (
                <tr key={minute}>
                  <th scope="row" className={styles.timeColumn}>
                    {rangeLabel}
                  </th>
                  {displayedDays.map((day) => {
                    const key = `${day.date}|${minute}`;
                    const slot =
                      day.isClosed
                        ? makeClosedSlot(day.date, minute)
                        : (slotMap.get(key) ?? makeClosedSlot(day.date, minute));
                    const selected = isSelected(slot, day);
                    return (
                      <td key={key} className={styles.slotColumn}>
                        {renderCell(slot, { day, isSelected: selected })}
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
  );
};
