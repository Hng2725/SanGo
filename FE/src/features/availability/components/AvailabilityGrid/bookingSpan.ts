import type { AvailabilitySlot } from '@sango/shared';

export type BookingSpanPosition = 'single' | 'start' | 'middle' | 'end';

export interface BookingSpanInfo {
  position: BookingSpanPosition;
  hours: number;
}

export function computeBookingSpan(
  rows: readonly number[],
  rowIndex: number,
  getSlotAtMinute: (minute: number) => AvailabilitySlot | undefined,
): BookingSpanInfo | undefined {
  const current = getSlotAtMinute(rows[rowIndex]);
  const bookingId = current?.status === 'BOOKED' ? current.booking?.id : undefined;
  if (!bookingId) return undefined;

  let before = 0;
  for (let i = rowIndex - 1; i >= 0; i -= 1) {
    const prev = getSlotAtMinute(rows[i]);
    if (prev?.status === 'BOOKED' && prev.booking?.id === bookingId) {
      before += 1;
    } else {
      break;
    }
  }

  let after = 0;
  for (let i = rowIndex + 1; i < rows.length; i += 1) {
    const next = getSlotAtMinute(rows[i]);
    if (next?.status === 'BOOKED' && next.booking?.id === bookingId) {
      after += 1;
    } else {
      break;
    }
  }

  const hours = before + 1 + after;
  if (hours <= 1) return { position: 'single', hours: 1 };
  if (before === 0) return { position: 'start', hours };
  if (after === 0) return { position: 'end', hours };
  return { position: 'middle', hours };
}
