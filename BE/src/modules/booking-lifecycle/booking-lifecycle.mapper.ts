import type { Prisma } from '@prisma/client';
import {
  COMPLAINT_OPEN_STATUSES,
  evaluateComplaintEligibility,
  type BookingActor,
  type BookingDetailDto,
  type BookingListItemDto,
  type BookingTimelineItem,
  type PriceBreakdownItem,
  type ReviewDto,
} from '@sango/shared';
import { getAllowedActions } from './allowed-actions';
import { getCancelDeadline } from './cancellation-policy';
import { paymentStatusSelect, toPaymentStatus } from '../payments/payment.mapper';

export const bookingLifecycleInclude = {
  payment: { select: paymentStatusSelect },
  court: {
    select: {
      id: true,
      name: true,
      sport: true,
      isActive: true,
      venue: {
        select: {
          id: true,
          name: true,
          slug: true,
          address: true,
          ownerId: true,
          status: true,
          cancelBeforeHours: true,
        },
      },
    },
  },
  customer: {
    select: { id: true, fullName: true, phone: true },
  },
  review: {
    include: {
      user: { select: { id: true, fullName: true } },
    },
  },
  complaints: {
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      code: true,
      status: true,
      adminResponse: true,
      rejectReason: true,
      resolvedAt: true,
      appealCount: true,
    },
  },
} satisfies Prisma.BookingInclude;

export type BookingLifecycleRecord = Prisma.BookingGetPayload<{
  include: typeof bookingLifecycleInclude;
}>;

function mapReview(record: BookingLifecycleRecord): ReviewDto | null {
  if (!record.review || record.review.deletedAt) return null;
  return {
    id: record.review.id,
    bookingId: record.review.bookingId,
    venueId: record.review.venueId,
    venueName: record.court.venue.name,
    rating: record.review.rating,
    comment: record.review.comment,
    ownerReply: record.review.ownerReply,
    createdAt: record.review.createdAt.toISOString(),
    updatedAt: record.review.updatedAt.toISOString(),
    user: {
      id: record.review.user.id,
      fullName: record.review.user.fullName,
    },
    court: {
      id: record.court.id,
      name: record.court.name,
    },
  };
}

function buildTimeline(record: BookingLifecycleRecord): BookingTimelineItem[] {
  const items: BookingTimelineItem[] = [{ status: 'PENDING', at: record.createdAt.toISOString() }];
  if (record.confirmedAt) {
    items.push({ status: 'CONFIRMED', at: record.confirmedAt.toISOString() });
  }
  if (record.completedAt) {
    items.push({ status: 'COMPLETED', at: record.completedAt.toISOString() });
  }
  if (record.status === 'NO_SHOW') {
    items.push({ status: 'NO_SHOW', at: record.updatedAt.toISOString() });
  }
  if (record.cancelledAt) {
    items.push({ status: 'CANCELLED', at: record.cancelledAt.toISOString() });
  }
  if (record.rejectedAt) {
    items.push({ status: 'REJECTED', at: record.rejectedAt.toISOString() });
  }
  return items;
}

export function resolveBookingCancelBeforeHours(record: BookingLifecycleRecord): number {
  return record.cancelBeforeHours ?? record.court.venue.cancelBeforeHours;
}

export function toBookingListItemDto(
  record: BookingLifecycleRecord,
  actor: BookingActor,
  now: Date,
): BookingListItemDto {
  const cancelBeforeHours = resolveBookingCancelBeforeHours(record);
  const isPaid = record.payment?.paidAt != null;
  const allowedActions = getAllowedActions(
    { status: record.status, startAt: record.startAt, endAt: record.endAt },
    actor,
    {
      now,
      cancelBeforeHours,
      hasReview: record.review !== null,
      isPaid,
    },
  );

  return {
    id: record.id,
    code: record.code,
    status: record.status,
    court: {
      id: record.court.id,
      name: record.court.name,
      sport: record.sportSnapshot ?? record.court.sport,
    },
    venue: {
      id: record.court.venue.id,
      name: record.court.venue.name,
      slug: record.court.venue.slug,
      address: record.court.venue.address,
    },
    customer: {
      id: record.customer.id,
      fullName: record.customer.fullName,
      phone: record.customer.phone,
    },
    startAt: record.startAt.toISOString(),
    endAt: record.endAt.toISOString(),
    totalPrice: record.totalPrice,
    priceBreakdown: record.priceBreakdown as unknown as PriceBreakdownItem[],
    contactPhone: record.contactPhone,
    note: record.note,
    cancelReason: record.cancelReason,
    rejectReason: record.rejectReason,
    recurringSeriesId: record.recurringSeriesId,
    createdAt: record.createdAt.toISOString(),
    allowedActions,
    payment: record.payment ? toPaymentStatus(record.payment, now) : undefined,
    ...(record.refundStatus !== undefined ? { refundStatus: record.refundStatus } : {}),
    ...(record.refundAmount !== undefined ? { refundAmount: record.refundAmount } : {}),
    ...(record.refundedAt !== undefined
      ? { refundedAt: record.refundedAt ? record.refundedAt.toISOString() : null }
      : {}),
    ...(record.refundNote !== undefined ? { refundNote: record.refundNote } : {}),
    ...(record.isWalkIn !== undefined ? { isWalkIn: record.isWalkIn } : {}),
    ...(record.walkInCustomerName !== undefined
      ? { walkInCustomerName: record.walkInCustomerName }
      : {}),
  };
}

export function toBookingDetailDto(
  record: BookingLifecycleRecord,
  actor: BookingActor,
  now: Date,
): BookingDetailDto {
  const base = toBookingListItemDto(record, actor, now);
  const cancelBeforeHours = resolveBookingCancelBeforeHours(record);
  const isPaid = record.payment?.paidAt != null;
  const cancelDeadline =
    record.status === 'CONFIRMED' || (record.status === 'PENDING' && isPaid)
      ? getCancelDeadline(record.startAt, cancelBeforeHours).toISOString()
      : null;

  const latestComplaint =
    (record.complaints ?? []).find((item) => COMPLAINT_OPEN_STATUSES.includes(item.status)) ??
    (record.complaints ?? [])[0] ??
    null;
  const hasOpenComplaint = latestComplaint
    ? COMPLAINT_OPEN_STATUSES.includes(latestComplaint.status)
    : false;
  const complaintEligibility = evaluateComplaintEligibility({
    status: record.status,
    startAt: record.startAt,
    now,
    hasOpenComplaint,
    isWalkIn: record.isWalkIn,
    issueType: isPaid ? 'PAYMENT_REFUND' : undefined,
  });

  return {
    ...base,
    cancelDeadline,
    timeline: buildTimeline(record),
    review: mapReview(record),
    venueCancelBeforeHours: cancelBeforeHours,
    activeComplaint: latestComplaint
      ? {
          id: latestComplaint.id,
          code: latestComplaint.code,
          status: latestComplaint.status,
          latestResponse:
            latestComplaint.status === 'REJECTED'
              ? (latestComplaint.rejectReason ?? latestComplaint.adminResponse)
              : latestComplaint.adminResponse,
          resolvedAt: latestComplaint.resolvedAt ? latestComplaint.resolvedAt.toISOString() : null,
          appealCount: latestComplaint.appealCount,
        }
      : null,
    complaintEligibility,
  };
}
