import { MAX_SLOTS_PER_BOOKING, type AvailabilitySlot } from '@sango/shared';

export interface ScheduleMetrics {
  total: number;
  pending: number;
  confirmed: number;
  completed: number;
  bookedSlots: number;
  operatingSlots: number;
  occupancyPercent: number;
  estimatedRevenue: number;
}

export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .trim();
}

export function matchesBookingSearch(slot: AvailabilitySlot, normalizedQuery: string): boolean {
  if (!normalizedQuery || slot.status !== 'BOOKED' || !slot.booking) return false;
  return (
    normalizeSearchText(slot.booking.customerName).includes(normalizedQuery) ||
    normalizeSearchText(slot.booking.code).includes(normalizedQuery)
  );
}

export function countMatchedBookings(
  slots: readonly AvailabilitySlot[],
  normalizedQuery: string,
): number {
  if (!normalizedQuery) return 0;
  const matchedIds = new Set<string>();
  for (const slot of slots) {
    if (matchesBookingSearch(slot, normalizedQuery) && slot.booking) {
      matchedIds.add(slot.booking.id);
    }
  }
  return matchedIds.size;
}

export function computeScheduleMetrics(slots: readonly AvailabilitySlot[]): ScheduleMetrics {
  const seen = new Map<string, string>();
  let bookedSlots = 0;
  let operatingSlots = 0;
  let estimatedRevenue = 0;

  for (const slot of slots) {
    if (slot.status !== 'CLOSED') {
      operatingSlots += 1;
    }
    if (slot.status === 'BOOKED') {
      bookedSlots += 1;
      estimatedRevenue += slot.price ?? 0;
      if (slot.booking) {
        seen.set(slot.booking.id, slot.booking.status);
      }
    }
  }

  let pending = 0;
  let confirmed = 0;
  let completed = 0;
  for (const status of seen.values()) {
    if (status === 'PENDING') pending += 1;
    if (status === 'CONFIRMED') confirmed += 1;
    if (status === 'COMPLETED') completed += 1;
  }

  return {
    total: seen.size,
    pending,
    confirmed,
    completed,
    bookedSlots,
    operatingSlots,
    occupancyPercent:
      operatingSlots > 0 ? Math.round((bookedSlots / operatingSlots) * 100) : 0,
    estimatedRevenue,
  };
}

export function collectConsecutiveAvailableSlots(
  slots: readonly AvailabilitySlot[],
  startSlot: AvailabilitySlot,
): AvailabilitySlot[] {
  const sorted = [...slots].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  const startIndex = sorted.findIndex((item) => item.startAt === startSlot.startAt);
  if (startIndex < 0) return [startSlot];

  const collected: AvailabilitySlot[] = [sorted[startIndex]];
  for (let i = startIndex + 1; i < sorted.length && collected.length < MAX_SLOTS_PER_BOOKING; i++) {
    const prev = collected[collected.length - 1];
    const candidate = sorted[i];
    if (candidate.status !== 'AVAILABLE' || candidate.startAt !== prev.endAt) {
      break;
    }
    collected.push(candidate);
  }
  return collected;
}