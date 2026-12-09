import {
  COMPLAINT_DESIRED_RESOLUTION_LABELS,
  COMPLAINT_RESOLUTION_TYPE_LABELS,
  COMPLAINT_STATUS_LABELS,
  COMPLAINT_TYPE_LABELS,
  type ComplaintDesiredResolution,
  type ComplaintEligibilityReason,
  type ComplaintResolutionType,
  type ComplaintSlaInfo,
  type ComplaintStatus,
  type ComplaintType,
} from '@sango/shared';
import type { Language } from '@/common/contexts/LanguageContext';

const COMPLAINT_STATUS_LABELS_EN: Record<ComplaintStatus, string> = {
  OPEN: 'Submitted',
  IN_PROGRESS: 'In progress',
  WAITING_CUSTOMER: 'Awaiting customer info',
  RESOLVED: 'Resolved',
  REJECTED: 'Rejected',
};

const COMPLAINT_TYPE_LABELS_EN: Record<ComplaintType, string> = {
  COURT_QUALITY: 'Court quality',
  SERVICE_ATTITUDE: 'Service attitude',
  WRONG_TIME_OR_COURT: 'Wrong time / court',
  PAYMENT_REFUND: 'Payment & refund',
  OWNER_CANCELLED: 'Cancelled by owner',
  OTHER: 'Other',
};

const COMPLAINT_DESIRED_RESOLUTION_LABELS_EN: Record<ComplaintDesiredResolution, string> = {
  FULL_REFUND: 'Full refund',
  PARTIAL_REFUND: 'Partial refund',
  RESCHEDULE: 'Reschedule',
  NOTE_ONLY: 'Note only',
};

const COMPLAINT_RESOLUTION_TYPE_LABELS_EN: Record<ComplaintResolutionType, string> = {
  FULL_REFUND: 'Full refund',
  PARTIAL_REFUND: 'Partial refund',
  RESCHEDULE: 'Reschedule',
  APOLOGY_OR_EXPLANATION: 'Apology / explanation',
  NO_ACTION: 'No action',
};

const PAYMENT_STATUS_LABELS_EN: Record<string, string> = {
  'Đã thanh toán': 'Paid',
  'Chờ xác nhận thanh toán': 'Pending payment confirmation',
  'Chưa thanh toán': 'Unpaid',
};

const ASSIGNEE_ROLE_LABELS_EN: Record<string, string> = {
  'Quản trị viên': 'Admin',
  'Chủ sân': 'Owner',
};

const ELIGIBILITY_MESSAGES_EN: Record<ComplaintEligibilityReason, string> = {
  PENDING_STATUS: 'This booking is not eligible to file a complaint.',
  NOT_STARTED:
    'You can only file a complaint after the booking starts or for a cancellation/payment issue.',
  EXPIRED_7_DAYS: 'The 7-day window to file a complaint after the booking time has expired.',
  HAS_OPEN_COMPLAINT: 'This booking already has an open complaint in progress.',
};

export function getComplaintStatusLabel(status: ComplaintStatus, language: Language): string {
  return language === 'en' ? COMPLAINT_STATUS_LABELS_EN[status] : COMPLAINT_STATUS_LABELS[status];
}

export function getComplaintTypeLabel(type: ComplaintType, language: Language): string {
  return language === 'en' ? COMPLAINT_TYPE_LABELS_EN[type] : COMPLAINT_TYPE_LABELS[type];
}

export function getComplaintDesiredResolutionLabel(
  resolution: ComplaintDesiredResolution,
  language: Language,
): string {
  return language === 'en'
    ? COMPLAINT_DESIRED_RESOLUTION_LABELS_EN[resolution]
    : COMPLAINT_DESIRED_RESOLUTION_LABELS[resolution];
}

export function getComplaintResolutionTypeLabel(
  resolution: ComplaintResolutionType,
  language: Language,
): string {
  return language === 'en'
    ? COMPLAINT_RESOLUTION_TYPE_LABELS_EN[resolution]
    : COMPLAINT_RESOLUTION_TYPE_LABELS[resolution];
}

export function getComplaintSlaLabel(
  sla: ComplaintSlaInfo,
  status: ComplaintStatus,
  language: Language,
): string {
  if (language !== 'en') return sla.label;
  if (status === 'RESOLVED' || status === 'REJECTED') return 'Closed';
  const prefix = sla.isFirstResponse ? 'First response' : 'Resolution';
  if (sla.isOverdue) {
    const overdueHours = Math.max(1, Math.ceil(Math.abs(sla.remainingMs) / 3_600_000));
    return overdueHours >= 24
      ? `${prefix} overdue by ${Math.floor(overdueHours / 24)}d`
      : `${prefix} overdue by ${overdueHours}h`;
  }
  const remainingHours = Math.ceil(sla.remainingMs / 3_600_000);
  return remainingHours >= 24
    ? `${prefix} due in ${Math.floor(remainingHours / 24)}d`
    : `${prefix} due in ${remainingHours}h`;
}

export function getComplaintPaymentStatusLabel(label: string, language: Language): string {
  if (language !== 'en') return label;
  return PAYMENT_STATUS_LABELS_EN[label] ?? label;
}

export function getAssigneeRoleLabel(roleLabel: string, language: Language): string {
  if (language !== 'en') return roleLabel;
  return ASSIGNEE_ROLE_LABELS_EN[roleLabel] ?? roleLabel;
}

export function getComplaintEligibilityMessage(
  reason: ComplaintEligibilityReason | null | undefined,
  fallback: string | null | undefined,
  language: Language,
): string | undefined {
  if (!fallback && !reason) return undefined;
  if (language !== 'en') return fallback ?? undefined;
  if (reason && ELIGIBILITY_MESSAGES_EN[reason]) return ELIGIBILITY_MESSAGES_EN[reason];
  return fallback ?? undefined;
}
