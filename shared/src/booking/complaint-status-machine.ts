import type { BookingStatus, ComplaintStatus, ComplaintType } from '../constants/booking-status';

export const COMPLAINT_WINDOW_DAYS = 7;
export const COMPLAINT_APPEAL_DAYS = 3;
export const COMPLAINT_FIRST_RESPONSE_HOURS = 24;
export const COMPLAINT_RESOLUTION_HOURS = 72;
export const MAX_COMPLAINT_ATTACHMENTS = 5;
export const MAX_COMPLAINT_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_COMPLAINT_VIDEO_BYTES = 50 * 1024 * 1024;

export const COMPLAINT_OPEN_STATUSES: readonly ComplaintStatus[] = [
  'OPEN',
  'IN_PROGRESS',
  'WAITING_CUSTOMER',
];

export const COMPLAINT_TRANSITIONS: Record<ComplaintStatus, readonly ComplaintStatus[]> = {
  OPEN: ['IN_PROGRESS'],
  IN_PROGRESS: ['WAITING_CUSTOMER', 'RESOLVED', 'REJECTED'],
  WAITING_CUSTOMER: ['IN_PROGRESS'],
  RESOLVED: [],
  REJECTED: [],
};

export function canTransitionComplaint(from: ComplaintStatus, to: ComplaintStatus): boolean {
  return COMPLAINT_TRANSITIONS[from].includes(to);
}

export class InvalidComplaintTransitionError extends Error {
  constructor(
    readonly from: ComplaintStatus,
    readonly to: ComplaintStatus,
  ) {
    super(`Không thể chuyển trạng thái khiếu nại từ ${from} sang ${to}`);
    this.name = 'InvalidComplaintTransitionError';
  }
}

export function assertComplaintTransition(from: ComplaintStatus, to: ComplaintStatus): void {
  if (!canTransitionComplaint(from, to)) {
    throw new InvalidComplaintTransitionError(from, to);
  }
}

export type ComplaintEligibilityReason =
  'PENDING_STATUS' | 'NOT_STARTED' | 'EXPIRED_7_DAYS' | 'HAS_OPEN_COMPLAINT';

export interface ComplaintEligibilityResult {
  allowed: boolean;
  reason: ComplaintEligibilityReason | null;
  message: string | null;
}

export function evaluateComplaintEligibility(input: {
  status: BookingStatus;
  startAt: Date;
  now: Date;
  hasOpenComplaint: boolean;
  issueType?: ComplaintType;
  isWalkIn?: boolean;
}): ComplaintEligibilityResult {
  if (input.isWalkIn) {
    return {
      allowed: false,
      reason: 'PENDING_STATUS',
      message: 'Không thể gửi khiếu nại cho đơn đặt trực tiếp tại sân.',
    };
  }

  if (input.hasOpenComplaint) {
    return {
      allowed: false,
      reason: 'HAS_OPEN_COMPLAINT',
      message: 'Đơn này đã có khiếu nại đang được xử lý.',
    };
  }

  if (input.status === 'PENDING') {
    return {
      allowed: false,
      reason: 'PENDING_STATUS',
      message: 'Đơn đang chờ xác nhận, chưa thể gửi khiếu nại.',
    };
  }

  if (input.status === 'NO_SHOW') {
    return {
      allowed: false,
      reason: 'PENDING_STATUS',
      message: 'Đơn bị đánh dấu không đến sân không đủ điều kiện gửi khiếu nại.',
    };
  }

  const isPaymentOrCancelIssue = input.status === 'CANCELLED' || input.status === 'REJECTED';
  const hasStarted = input.startAt.getTime() <= input.now.getTime();
  if (
    !isPaymentOrCancelIssue &&
    input.issueType !== 'PAYMENT_REFUND' &&
    input.status !== 'COMPLETED' &&
    !hasStarted
  ) {
    return {
      allowed: false,
      reason: 'NOT_STARTED',
      message: 'Chỉ có thể khiếu nại sau khi đơn đã bắt đầu giờ chơi hoặc có sự cố hủy/thanh toán.',
    };
  }

  const deadlineMs = input.startAt.getTime() + COMPLAINT_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  if (input.now.getTime() > deadlineMs) {
    return {
      allowed: false,
      reason: 'EXPIRED_7_DAYS',
      message: 'Đã quá thời hạn 7 ngày kể từ giờ chơi để gửi khiếu nại.',
    };
  }

  return { allowed: true, reason: null, message: null };
}

export function canAppealComplaint(input: {
  status: ComplaintStatus;
  resolvedAt: Date | null;
  appealCount: number;
  now: Date;
}): boolean {
  if (input.status !== 'RESOLVED' && input.status !== 'REJECTED') {
    return false;
  }
  if (input.appealCount >= 1 || !input.resolvedAt) {
    return false;
  }
  const appealDeadlineMs = input.resolvedAt.getTime() + COMPLAINT_APPEAL_DAYS * 24 * 60 * 60 * 1000;
  return input.now.getTime() <= appealDeadlineMs;
}

export interface ComplaintSlaInfo {
  targetAt: Date;
  isFirstResponse: boolean;
  isOverdue: boolean;
  isNearDue: boolean;
  remainingMs: number;
  label: string;
}

export function getComplaintSlaInfo(input: {
  status: ComplaintStatus;
  firstRespondedAt: Date | null;
  firstResponseDueAt: Date;
  dueAt: Date;
  now: Date;
}): ComplaintSlaInfo {
  const isTerminal = input.status === 'RESOLVED' || input.status === 'REJECTED';
  const isFirstResponse = !input.firstRespondedAt && input.status === 'OPEN';
  const targetAt = isFirstResponse ? input.firstResponseDueAt : input.dueAt;
  const remainingMs = targetAt.getTime() - input.now.getTime();
  const prefix = isFirstResponse ? 'Hạn phản hồi' : 'Hạn giải quyết';

  if (isTerminal) {
    return {
      targetAt,
      isFirstResponse,
      isOverdue: false,
      isNearDue: false,
      remainingMs: 0,
      label: 'Đã đóng',
    };
  }

  if (remainingMs <= 0) {
    const overdueHours = Math.max(1, Math.ceil(Math.abs(remainingMs) / 3_600_000));
    return {
      targetAt,
      isFirstResponse,
      isOverdue: true,
      isNearDue: false,
      remainingMs,
      label:
        overdueHours >= 24
          ? `${prefix} quá ${Math.floor(overdueHours / 24)} ngày`
          : `${prefix} quá ${overdueHours} giờ`,
    };
  }

  const remainingHours = Math.ceil(remainingMs / 3_600_000);
  const isNearDue = remainingMs <= 6 * 3_600_000;
  return {
    targetAt,
    isFirstResponse,
    isOverdue: false,
    isNearDue,
    remainingMs,
    label:
      remainingHours >= 24
        ? `${prefix} còn ${Math.floor(remainingHours / 24)} ngày`
        : `${prefix} còn ${remainingHours} giờ`,
  };
}
