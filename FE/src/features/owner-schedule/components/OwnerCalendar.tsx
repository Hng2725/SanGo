import { useRef, type PointerEvent } from 'react';
import { Grid, Spin } from 'antd';
import {
  BOOKING_STATUS_LABELS,
  SLOT_MINUTES,
  formatMinute,
  toVnParts,
  type AvailabilitySlot,
} from '@sango/shared';
import { formatCurrency } from '@/common/utils/format';
import { useAvailabilityGridContext } from '@/features/availability';
import styles from './OwnerCalendar.module.css';

interface OwnerCalendarProps {
  onBookingClick: (id: string) => void;
}

interface CalendarBlock {
  first: AvailabilitySlot;
  last: AvailabilitySlot;
  row: number;
  length: number;
}

const statusLabels = {
  BOOKED: 'Đã đặt',
  HELD: 'Đang giữ chỗ',
  HELD_BY_ME: 'Đang giữ chỗ',
  MAINTENANCE: 'Bảo trì',
  AVAILABLE: 'Trống',
  PAST: 'Đã qua',
  CLOSED: 'Nghỉ',
} satisfies Record<AvailabilitySlot['status'], string>;

function BookingBlock({ block, onBookingClick }: { block: CalendarBlock } & OwnerCalendarProps) {
  const { first, last, row, length } = block;
  const booking = first.booking;
  const status = booking ? BOOKING_STATUS_LABELS[booking.status] : statusLabels[first.status];
  const title = booking?.customerName ?? status;
  const time = `${formatMinute(first.minuteOfDay)} – ${formatMinute(last.minuteOfDay + SLOT_MINUTES)}`;
  const label = `Khung ${formatMinute(first.minuteOfDay)} - ${title} - ${time} - ${status}`;
  const props = {
    className: styles.event,
    'data-tone': booking?.status ?? first.status,
    style: { gridRow: `${row + 1} / span ${length}`, gridColumn: 1 },
    title: `${title} · ${time} · ${status}`,
  };
  const content = (
    <>
      <strong>{title}</strong>
      <span>{time}</span>
      <span>{status}</span>
    </>
  );
  return booking ? (
    <button {...props} type="button" aria-label={label} onClick={() => onBookingClick(booking.id)}>
      {content}
    </button>
  ) : (
    <div {...props}>{content}</div>
  );
}

export function OwnerCalendar({ onBookingClick }: OwnerCalendarProps) {
  const { days, rows, slotMap, isFetching, activeMobileDate, setActiveMobileDate } =
    useAvailabilityGridContext();
  const screens = Grid.useBreakpoint();
  const singleDay = (screens.xs || screens.sm) && screens.md === false;
  const visibleDays = singleDay ? days.filter((day) => day.date === activeMobileDate) : days;
  const now = toVnParts(new Date());
  const drag = useRef<{ id: number; x: number; left: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    suppressClick.current = false;
    const viewport = event.currentTarget;
    if (viewport.scrollWidth <= viewport.clientWidth) return;
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      left: viewport.scrollLeft,
      moved: false,
    };
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    const delta = event.clientX - active.x;
    if (!active.moved && Math.abs(delta) < 5) return;
    if (!active.moved) event.currentTarget.setPointerCapture?.(event.pointerId);
    active.moved = true;
    event.currentTarget.scrollLeft = active.left - delta;
  }

  function stopDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    suppressClick.current = drag.current.moved && event.type === 'pointerup';
    drag.current = null;
  }

  if (!rows.length) {
    return (
      <p role="status" className={styles.empty}>
        {isFetching ? 'Đang tải lịch sân…' : 'Không có khung giờ hoạt động trong tuần này.'}
      </p>
    );
  }

  return (
    <Spin spinning={isFetching}>
      {singleDay && (
        <div className={styles.dayPicker} role="group" aria-label="Chọn ngày trong tuần">
          {days.map((day) => (
            <button
              key={day.date}
              type="button"
              aria-pressed={day.date === activeMobileDate}
              onClick={() => setActiveMobileDate(day.date)}
            >
              {day.dayLabel} {day.shortDateLabel}
            </button>
          ))}
        </div>
      )}
      <div
        className={styles.viewport}
        role="region"
        aria-label="Lịch sân theo tuần"
        tabIndex={0}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
        onLostPointerCapture={stopDrag}
        onPointerLeave={(event) => {
          if (!drag.current?.moved) stopDrag(event);
        }}
        onClickCapture={(event) => {
          if (!suppressClick.current || event.detail === 0) return;
          suppressClick.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <div
          className={styles.calendar}
          style={{
            gridTemplateColumns: `3.6rem repeat(${visibleDays.length}, minmax(${singleDay ? '0' : '6.5rem'}, 1fr))`,
          }}
        >
          <div className={styles.hourColumn} aria-hidden="true">
            <div className={styles.dayHeading} />
            {rows.map((minute) => (
              <div key={minute} className={styles.hour}>
                {formatMinute(minute)}
              </div>
            ))}
          </div>
          {visibleDays.map((day) => {
            const slots = rows.map((minute) =>
              day.isClosed ? undefined : slotMap.get(`${day.date}|${minute}`),
            );
            const blocks: CalendarBlock[] = [];
            slots.forEach((slot, row) => {
              if (
                !slot ||
                slot.status === 'AVAILABLE' ||
                slot.status === 'PAST' ||
                slot.status === 'CLOSED'
              )
                return;
              const previous = blocks[blocks.length - 1];
              const sameEvent = slot.booking
                ? previous?.first.booking?.id === slot.booking.id &&
                  previous.first.booking?.status === slot.booking.status
                : slot.status === 'MAINTENANCE';
              if (
                previous &&
                sameEvent &&
                previous.row + previous.length === row &&
                previous.last.status === slot.status &&
                previous.last.endAt === slot.startAt
              ) {
                previous.last = slot;
                previous.length += 1;
              } else {
                blocks.push({ first: slot, last: slot, row, length: 1 });
              }
            });
            const free = slots.filter((slot) => slot?.status === 'AVAILABLE').length;
            const headingId = `owner-calendar-${day.date}`;
            return (
              <section
                key={day.date}
                aria-labelledby={headingId}
                className={styles.day}
                data-today={day.isToday}
              >
                <h3
                  className={styles.dayHeading}
                  id={headingId}
                  aria-current={day.isToday ? 'date' : undefined}
                >
                  <span className={styles.weekday}>{day.dayLabel}</span>
                  <time dateTime={day.date}>
                    {day.shortDateLabel.replace(/^0/, '')}
                  </time>
                  <span>{day.isClosed ? 'Nghỉ' : `${free} giờ trống`}</span>
                </h3>
                <div
                  className={styles.timeline}
                  style={{ gridTemplateRows: `repeat(${rows.length}, var(--calendar-hour))` }}
                >
                  {rows.map((minute, row) => {
                    const slot = slots[row];
                    const freeSlot = slot?.status === 'AVAILABLE';
                    const price = freeSlot && slot.price !== null ? formatCurrency(slot.price) : '';
                    const isNow =
                      day.isToday &&
                      minute <= now.minuteOfDay &&
                      now.minuteOfDay < minute + SLOT_MINUTES;
                    return (
                      <div
                        key={minute}
                        className={styles.hourSlot}
                        style={{ gridColumn: 1, gridRow: row + 1 }}
                        data-status={slot?.status ?? 'CLOSED'}
                        title={
                          freeSlot
                            ? `${formatMinute(minute)} · Trống${price && ` · ${price}`}`
                            : undefined
                        }
                      >
                        {freeSlot && (
                          <span className={styles.freeSlot}>
                            {formatMinute(minute)} · Trống
                            {price && (
                              <>
                                <br />
                                {price}
                              </>
                            )}
                          </span>
                        )}
                        {isNow && (
                          <span
                            className={styles.now}
                            aria-hidden="true"
                            style={{ top: `${((now.minuteOfDay - minute) / SLOT_MINUTES) * 100}%` }}
                          />
                        )}
                      </div>
                    );
                  })}
                  {blocks.map((block) => (
                    <BookingBlock key={block.row} block={block} onBookingClick={onBookingClick} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </Spin>
  );
}
