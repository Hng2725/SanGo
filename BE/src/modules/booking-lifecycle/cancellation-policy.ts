import type { BookingStatus } from '@sango/shared';

export type CancellationDecision =
  | { allowed: true; deadline: Date | null }
  | {
      allowed: false;
      reason: 'INVALID_STATUS' | 'ALREADY_STARTED' | 'TOO_LATE';
      deadline: Date | null;
    };

export interface EvaluateCancellationInput {
  status: BookingStatus;
  startAt: Date;
  now: Date;
  cancelBeforeHours: number;
  actor: 'CUSTOMER' | 'OWNER' | 'ADMIN';
  isPaid?: boolean;
}

export function getCancelDeadline(startAt: Date, cancelBeforeHours: number): Date {
  return new Date(startAt.getTime() - cancelBeforeHours * 3600_000);
}

export function evaluateCancellation(input: EvaluateCancellationInput): CancellationDecision {
  const { status, startAt, now, cancelBeforeHours, actor, isPaid = false } = input;

  if (status !== 'PENDING' && status !== 'CONFIRMED') {
    return { allowed: false, reason: 'INVALID_STATUS', deadline: null };
  }

  if (actor === 'OWNER' && status !== 'CONFIRMED') {
    return { allowed: false, reason: 'INVALID_STATUS', deadline: null };
  }

  const requiresDeadline = status === 'CONFIRMED' || (status === 'PENDING' && isPaid);
  const deadline = requiresDeadline ? getCancelDeadline(startAt, cancelBeforeHours) : null;

  if (actor === 'ADMIN') {
    return { allowed: true, deadline };
  }

  if (now.getTime() >= startAt.getTime()) {
    return { allowed: false, reason: 'ALREADY_STARTED', deadline };
  }

  if (actor === 'OWNER') {
    return { allowed: true, deadline };
  }

  if (!requiresDeadline) {
    return { allowed: true, deadline: null };
  }

  if (deadline && now.getTime() <= deadline.getTime()) {
    return { allowed: true, deadline };
  }

  return { allowed: false, reason: 'TOO_LATE', deadline };
}
