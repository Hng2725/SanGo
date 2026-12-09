import { describe, expect, it } from 'vitest';
import { COMPLAINT_STATUSES } from '../constants/booking-status';
import {
  assertComplaintTransition,
  canAppealComplaint,
  canTransitionComplaint,
  evaluateComplaintEligibility,
  getComplaintSlaInfo,
  InvalidComplaintTransitionError,
} from './complaint-status-machine';

describe('complaint-status-machine', () => {
  it('cho phép đúng luồng chuyển trạng thái khiếu nại và chặn nhảy cóc/ngược', () => {
    const allowedPairs = new Set([
      'OPEN->IN_PROGRESS',
      'IN_PROGRESS->WAITING_CUSTOMER',
      'IN_PROGRESS->RESOLVED',
      'IN_PROGRESS->REJECTED',
      'WAITING_CUSTOMER->IN_PROGRESS',
    ]);

    for (const from of COMPLAINT_STATUSES) {
      for (const to of COMPLAINT_STATUSES) {
        const expected = allowedPairs.has(`${from}->${to}`);
        expect(canTransitionComplaint(from, to)).toBe(expected);
        if (expected) {
          expect(() => assertComplaintTransition(from, to)).not.toThrow();
        } else {
          expect(() => assertComplaintTransition(from, to)).toThrow(
            InvalidComplaintTransitionError,
          );
        }
      }
    }
  });

  it('kiểm tra điều kiện khiếu nại: chặn PENDING, chưa tới giờ, quá 7 ngày, hoặc đang có khiếu nại mở', () => {
    const startAt = new Date('2027-01-31T07:00:00.000Z');

    expect(
      evaluateComplaintEligibility({
        status: 'PENDING',
        startAt,
        now: new Date('2027-01-31T08:00:00.000Z'),
        hasOpenComplaint: false,
      }),
    ).toMatchObject({ allowed: false, reason: 'PENDING_STATUS' });

    expect(
      evaluateComplaintEligibility({
        status: 'NO_SHOW',
        startAt,
        now: new Date('2027-01-31T08:00:00.000Z'),
        hasOpenComplaint: false,
      }),
    ).toMatchObject({ allowed: false, reason: 'PENDING_STATUS' });

    expect(
      evaluateComplaintEligibility({
        status: 'COMPLETED',
        startAt,
        now: new Date('2027-01-31T08:00:00.000Z'),
        hasOpenComplaint: false,
        isWalkIn: true,
      }),
    ).toMatchObject({ allowed: false, reason: 'PENDING_STATUS' });

    expect(
      evaluateComplaintEligibility({
        status: 'CONFIRMED',
        startAt,
        now: new Date('2027-01-31T06:59:00.000Z'),
        hasOpenComplaint: false,
      }),
    ).toMatchObject({ allowed: false, reason: 'NOT_STARTED' });

    expect(
      evaluateComplaintEligibility({
        status: 'CONFIRMED',
        startAt,
        now: new Date('2027-01-31T06:59:00.000Z'),
        hasOpenComplaint: false,
        issueType: 'PAYMENT_REFUND',
      }),
    ).toMatchObject({ allowed: true });

    expect(
      evaluateComplaintEligibility({
        status: 'CONFIRMED',
        startAt,
        now: new Date('2027-01-31T07:00:00.000Z'),
        hasOpenComplaint: false,
      }),
    ).toMatchObject({ allowed: true, reason: null });

    expect(
      evaluateComplaintEligibility({
        status: 'CANCELLED',
        startAt,
        now: new Date('2027-01-30T07:00:00.000Z'),
        hasOpenComplaint: false,
      }),
    ).toMatchObject({ allowed: true, reason: null });

    expect(
      evaluateComplaintEligibility({
        status: 'COMPLETED',
        startAt,
        now: new Date('2027-02-07T07:00:00.000Z'),
        hasOpenComplaint: false,
      }),
    ).toMatchObject({ allowed: true, reason: null });

    expect(
      evaluateComplaintEligibility({
        status: 'COMPLETED',
        startAt,
        now: new Date('2027-02-07T07:00:01.000Z'),
        hasOpenComplaint: false,
      }),
    ).toMatchObject({ allowed: false, reason: 'EXPIRED_7_DAYS' });

    expect(
      evaluateComplaintEligibility({
        status: 'COMPLETED',
        startAt,
        now: new Date('2027-02-01T07:00:00.000Z'),
        hasOpenComplaint: true,
      }),
    ).toMatchObject({ allowed: false, reason: 'HAS_OPEN_COMPLAINT' });
  });

  it('kiểm tra quyền phản đối 1 lần trong 3 ngày sau khi RESOLVED/REJECTED', () => {
    const resolvedAt = new Date('2027-02-01T10:00:00.000Z');
    expect(
      canAppealComplaint({
        status: 'RESOLVED',
        resolvedAt,
        appealCount: 0,
        now: new Date('2027-02-04T10:00:00.000Z'),
      }),
    ).toBe(true);

    expect(
      canAppealComplaint({
        status: 'REJECTED',
        resolvedAt,
        appealCount: 0,
        now: new Date('2027-02-04T10:00:01.000Z'),
      }),
    ).toBe(false);

    expect(
      canAppealComplaint({
        status: 'RESOLVED',
        resolvedAt,
        appealCount: 1,
        now: new Date('2027-02-02T10:00:00.000Z'),
      }),
    ).toBe(false);
  });

  it('tính SLA phản hồi đầu tiên 24h và giải quyết 3 ngày', () => {
    const firstResponseDueAt = new Date('2027-02-01T10:00:00.000Z');
    const dueAt = new Date('2027-02-03T10:00:00.000Z');

    const firstOpen = getComplaintSlaInfo({
      status: 'OPEN',
      firstRespondedAt: null,
      firstResponseDueAt,
      dueAt,
      now: new Date('2027-02-01T06:00:00.000Z'),
    });
    expect(firstOpen.isFirstResponse).toBe(true);
    expect(firstOpen.isNearDue).toBe(true);
    expect(firstOpen.isOverdue).toBe(false);

    const overdue = getComplaintSlaInfo({
      status: 'IN_PROGRESS',
      firstRespondedAt: new Date('2027-01-31T12:00:00.000Z'),
      firstResponseDueAt,
      dueAt,
      now: new Date('2027-02-03T13:00:00.000Z'),
    });
    expect(overdue.isOverdue).toBe(true);
  });
});
