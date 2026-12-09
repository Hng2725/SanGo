import type { Prisma } from '@prisma/client';
import type { ComplaintAssigneeOptionDto, ComplaintDetailDto, ComplaintDto } from '@sango/shared';

export const complaintInclude = {
  venue: { select: { id: true, name: true, ownerId: true } },
  booking: {
    select: {
      id: true,
      code: true,
      status: true,
      startAt: true,
      endAt: true,
      totalPrice: true,
      isWalkIn: true,
      refundStatus: true,
      refundAmount: true,
      payment: { select: { paidAt: true, amount: true, receivedAmount: true } },
      court: { select: { name: true } },
    },
  },
  author: { select: { id: true, fullName: true, email: true, phone: true } },
  handledBy: { select: { id: true, fullName: true } },
  attachments: { orderBy: { createdAt: 'asc' } },
  events: {
    orderBy: { createdAt: 'asc' },
    include: { actor: { select: { id: true, fullName: true, role: true } } },
  },
} satisfies Prisma.ComplaintInclude;

export type ComplaintWithRelations = Prisma.ComplaintGetPayload<{
  include: typeof complaintInclude;
}>;

function resolvePaymentStatusLabel(
  booking: NonNullable<ComplaintWithRelations['booking']>,
  complaintRefundStatus: string,
): string {
  if (booking.refundStatus === 'COMPLETED' || complaintRefundStatus === 'COMPLETED') {
    return 'Đã hoàn tiền';
  }
  if (booking.refundStatus === 'PENDING' || complaintRefundStatus === 'PENDING') {
    return 'Chờ hoàn tiền';
  }
  if (booking.payment?.paidAt != null) {
    return 'Đã thanh toán online';
  }
  return 'Chưa có dữ liệu xác nhận thanh toán';
}

export function toComplaintDto(
  complaint: ComplaintWithRelations,
  options?: { forCustomer?: boolean },
): ComplaintDto {
  const forCustomer = options?.forCustomer ?? false;
  const events = (complaint.events ?? [])
    .filter((event) => !forCustomer || !event.isInternal)
    .map((event) => ({
      id: event.id,
      actorId: event.actorId,
      actorName: event.actor?.fullName ?? null,
      actorRole: event.actor?.role ?? null,
      fromStatus: event.fromStatus,
      toStatus: event.toStatus,
      message: event.message,
      isInternal: event.isInternal,
      createdAt: event.createdAt.toISOString(),
    }));

  return {
    id: complaint.id,
    code: complaint.code,
    venueId: complaint.venueId,
    venue: { id: complaint.venue.id, name: complaint.venue.name },
    bookingId: complaint.bookingId,
    bookingCode: complaint.booking?.code ?? null,
    booking: complaint.booking
      ? {
          id: complaint.booking.id,
          code: complaint.booking.code,
          status: complaint.booking.status,
          courtName: complaint.booking.court.name,
          venueName: complaint.venue.name,
          startAt: complaint.booking.startAt.toISOString(),
          endAt: complaint.booking.endAt.toISOString(),
          totalPrice: complaint.booking.totalPrice,
          paymentStatusLabel: resolvePaymentStatusLabel(complaint.booking, complaint.refundStatus),
        }
      : null,
    author: complaint.author,
    type: complaint.type,
    title: complaint.title,
    content: complaint.content,
    desiredResolution: complaint.desiredResolution,
    requestedAmount: complaint.requestedAmount,
    contactPhone: complaint.contactPhone,
    status: complaint.status,
    assigneeId: complaint.handledById,
    handledBy: complaint.handledBy,
    resolutionType:
      forCustomer && complaint.status !== 'RESOLVED' ? null : complaint.resolutionType,
    refundAmount: forCustomer && complaint.status !== 'RESOLVED' ? null : complaint.refundAmount,
    refundStatus: forCustomer && complaint.status !== 'RESOLVED' ? 'NONE' : complaint.refundStatus,
    rejectReason: forCustomer && complaint.status !== 'REJECTED' ? null : complaint.rejectReason,
    adminResponse: complaint.adminResponse,
    draftResponse: forCustomer ? null : complaint.draftResponse,
    draftRejectReason: forCustomer ? null : complaint.draftRejectReason,
    draftStatus: forCustomer ? null : complaint.draftStatus,
    internalNote: forCustomer ? null : complaint.internalNote,
    firstRespondedAt: complaint.firstRespondedAt ? complaint.firstRespondedAt.toISOString() : null,
    firstResponseDueAt: complaint.firstResponseDueAt.toISOString(),
    dueAt: complaint.dueAt.toISOString(),
    resolvedAt: complaint.resolvedAt ? complaint.resolvedAt.toISOString() : null,
    appealCount: complaint.appealCount,
    appealedAt: complaint.appealedAt ? complaint.appealedAt.toISOString() : null,
    attachments: (complaint.attachments ?? []).map((item) => ({
      id: item.id,
      url: item.url,
      type: item.type,
      size: item.size,
      mimeType: item.mimeType,
      fileName: item.fileName,
    })),
    events,
    createdAt: complaint.createdAt.toISOString(),
    updatedAt: complaint.updatedAt.toISOString(),
  };
}

export function toComplaintDetailDto(
  complaint: ComplaintWithRelations,
  assigneeOptions: ComplaintAssigneeOptionDto[],
  options?: { forCustomer?: boolean },
): ComplaintDetailDto {
  return {
    ...toComplaintDto(complaint, options),
    assigneeOptions,
  };
}
