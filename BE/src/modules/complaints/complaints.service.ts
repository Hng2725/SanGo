import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import { HttpStatus, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Prisma } from '@prisma/client';
import {
  assertComplaintTransition,
  canAppealComplaint,
  COMPLAINT_FIRST_RESPONSE_HOURS,
  COMPLAINT_OPEN_STATUSES,
  COMPLAINT_RESOLUTION_HOURS,
  evaluateComplaintEligibility,
  InvalidComplaintTransitionError,
  MAX_COMPLAINT_IMAGE_BYTES,
  MAX_COMPLAINT_VIDEO_BYTES,
  vnDateMinuteToUtc,
  type AdminComplaintsQuery,
  type AppealComplaintInput,
  type AuthUser,
  type ComplaintAssigneeOptionDto,
  type ComplaintDetailDto,
  type ComplaintDto,
  type CreateComplaintInput,
  type MyComplaintsQuery,
  type Paginated,
  type SupplementComplaintInput,
  type UpdateComplaintInput,
  type UploadedComplaintAttachmentDto,
} from '@sango/shared';
import { AppEvents, type ComplaintEventPayload } from '../../common/events/app-events';
import { AppException } from '../../common/exceptions/app.exception';
import { paginate, toSkipTake } from '../../common/utils/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { complaintInclude, toComplaintDetailDto, toComplaintDto } from './complaints.mapper';

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);

const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
};

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'complaints');

@Injectable()
export class ComplaintsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private async nextComplaintCode(tx: Prisma.TransactionClient): Promise<string> {
    const codes = await tx.complaint.findMany({
      where: { code: { startsWith: 'KN-' } },
      select: { code: true },
    });
    const lastNumber = codes.reduce((max, item) => {
      const match = /^KN-(\d+)$/.exec(item.code);
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    const nextNumber = Number.isFinite(lastNumber) && lastNumber > 0 ? lastNumber + 1 : 1;
    return `KN-${String(nextNumber).padStart(4, '0')}`;
  }

  async uploadAttachment(
    userId: string,
    file?: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
  ): Promise<UploadedComplaintAttachmentDto> {
    if (!file) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Vui lòng chọn tệp tải lên',
      );
    }

    const isImage = ALLOWED_IMAGE_MIMES.has(file.mimetype);
    const isVideo = ALLOWED_VIDEO_MIMES.has(file.mimetype);
    if (!isImage && !isVideo) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Chỉ hỗ trợ ảnh (JPG, PNG, WebP) hoặc video (MP4, WebM, MOV)',
      );
    }

    const maxBytes = isVideo ? MAX_COMPLAINT_VIDEO_BYTES : MAX_COMPLAINT_IMAGE_BYTES;
    if (file.size <= 0 || file.size > maxBytes) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        isVideo ? 'Video minh chứng tối đa 50 MB' : 'Ảnh minh chứng tối đa 5 MB',
      );
    }

    if (!this.hasValidMagicBytes(file.buffer, file.mimetype)) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Nội dung tệp minh chứng không khớp với định dạng cho phép',
      );
    }

    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    const ext = MIME_EXTENSIONS[file.mimetype] ?? '';
    const storedName = `${userId}--${randomUUID()}${ext}`;
    await fs.writeFile(path.join(UPLOAD_DIR, storedName), file.buffer);

    return {
      url: `/api/complaints/attachments/${storedName}`,
      type: isVideo ? 'VIDEO' : 'IMAGE',
      size: file.size,
      mimeType: file.mimetype,
      fileName: file.originalname || storedName,
    };
  }

  resolveAttachmentPath(filename: string): string {
    if (!/^[a-zA-Z0-9._-]+$/.test(filename) || filename.includes('..')) {
      throw new AppException(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Tên tệp không hợp lệ');
    }
    return path.join(UPLOAD_DIR, filename);
  }

  async authorizeAttachment(filename: string, user: AuthUser): Promise<string> {
    const filePath = this.resolveAttachmentPath(filename);
    if (user.role === 'CUSTOMER' && filename.startsWith(`${user.id}--`)) return filePath;
    const attachment = await this.prisma.complaintAttachment.findFirst({
      where: {
        url: `/api/complaints/attachments/${filename}`,
        complaint:
          user.role === 'ADMIN'
            ? {}
            : user.role === 'OWNER'
              ? { venue: { ownerId: user.id } }
              : { authorId: user.id },
      },
      select: { id: true },
    });
    if (!attachment)
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Tệp minh chứng không tồn tại');
    return filePath;
  }

  async removePendingAttachment(filename: string, userId: string) {
    const filePath = this.resolveAttachmentPath(filename);
    if (!filename.startsWith(`${userId}--`)) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Tệp minh chứng không tồn tại');
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('sango_complaint_create'))::text AS locked`;
      const linked = await tx.complaintAttachment.findFirst({
        where: { url: `/api/complaints/attachments/${filename}` },
        select: { id: true },
      });
      if (linked)
        throw new AppException(HttpStatus.CONFLICT, 'CONFLICT', 'Không thể xóa minh chứng đã gửi');
      await fs.unlink(filePath).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
      return { success: true };
    });
  }

  private hasValidMagicBytes(buffer: Buffer, mimetype: string): boolean {
    if (!buffer || buffer.length < 4) return false;
    switch (mimetype) {
      case 'image/jpeg':
        return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
      case 'image/png':
        return (
          buffer.length >= 8 &&
          buffer[0] === 0x89 &&
          buffer[1] === 0x50 &&
          buffer[2] === 0x4e &&
          buffer[3] === 0x47
        );
      case 'image/webp':
        return (
          buffer.length >= 12 &&
          buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
          buffer.subarray(8, 12).toString('ascii') === 'WEBP'
        );
      case 'video/webm':
        return buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
      case 'video/mp4':
      case 'video/quicktime':
        return buffer.length >= 8 && buffer.subarray(4, 8).toString('ascii') === 'ftyp';
      default:
        return false;
    }
  }

  private async validateAttachments(
    tx: Prisma.TransactionClient,
    userId: string,
    files: CreateComplaintInput['attachments'],
  ): Promise<void> {
    const list = files ?? [];
    if (list.length === 0) return;

    const urls = list.map((f) => f.url);
    if (new Set(urls).size !== urls.length) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Danh sách tệp minh chứng có tệp bị trùng lặp',
      );
    }

    for (const file of list) {
      const prefix = `/api/complaints/attachments/${userId}--`;
      if (
        !file.url.startsWith(prefix) ||
        MIME_EXTENSIONS[file.mimeType] === undefined ||
        !file.url.endsWith(MIME_EXTENSIONS[file.mimeType]) ||
        (file.type === 'IMAGE') !== ALLOWED_IMAGE_MIMES.has(file.mimeType)
      ) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          'Tệp minh chứng không hợp lệ',
        );
      }
      const filename = file.url.slice('/api/complaints/attachments/'.length);
      const info = await fs.stat(this.resolveAttachmentPath(filename)).catch(() => null);
      if (!info?.isFile() || info.size !== file.size)
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          'Không tìm thấy tệp minh chứng',
        );
    }

    const reused = await tx.complaintAttachment.findFirst({
      where: { url: { in: urls } },
      select: { id: true },
    });
    if (reused) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'CONFLICT',
        'Tệp minh chứng đã được gắn vào một khiếu nại khác',
      );
    }
  }

  async create(userId: string, input: CreateComplaintInput): Promise<ComplaintDto> {
    const now = new Date();
    const venue = await this.prisma.venue.findUnique({
      where: { id: input.venueId },
      select: { id: true },
    });
    if (!venue) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Cụm sân không tồn tại');
    }

    if (input.bookingId) {
      const booking = await this.prisma.booking.findUnique({
        where: { id: input.bookingId },
        include: {
          court: { select: { venueId: true } },
          complaints: {
            where: { status: { in: [...COMPLAINT_OPEN_STATUSES] } },
            select: { id: true },
            take: 1,
          },
        },
      });
      if (!booking) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Đơn đặt sân không tồn tại');
      }
      if (booking.customerId !== userId) {
        throw new AppException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'Bạn không có quyền khiếu nại cho đơn đặt của người khác',
        );
      }
      if (booking.court.venueId !== input.venueId) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          'Đơn đặt sân không thuộc cụm sân đã chọn',
        );
      }

      const eligibility = evaluateComplaintEligibility({
        status: booking.status,
        startAt: booking.startAt,
        now,
        hasOpenComplaint: (booking.complaints ?? []).length > 0,
        issueType: input.type,
        isWalkIn: booking.isWalkIn,
      });
      if (!eligibility.allowed) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'CONFLICT',
          eligibility.message ?? 'Đơn đặt này hiện không đủ điều kiện gửi khiếu nại',
        );
      }

      if (
        booking.startAt > now &&
        (booking.status === 'CANCELLED' || booking.status === 'REJECTED') &&
        input.type !== 'PAYMENT_REFUND' &&
        input.type !== 'OWNER_CANCELLED'
      ) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'CONFLICT',
          'Trước giờ chơi chỉ có thể khiếu nại sự cố thanh toán hoặc hủy sân.',
        );
      }

      if (
        input.desiredResolution === 'PARTIAL_REFUND' &&
        input.requestedAmount !== undefined &&
        input.requestedAmount > booking.totalPrice
      ) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          'Số tiền đề nghị hoàn không được vượt quá tổng tiền đơn đặt',
        );
      }
    }

    const firstResponseDueAt = new Date(now.getTime() + COMPLAINT_FIRST_RESPONSE_HOURS * 3_600_000);
    const dueAt = new Date(now.getTime() + COMPLAINT_RESOLUTION_HOURS * 3_600_000);

    const created = await this.prisma.$transaction(async (tx) => {
      // Serialize code allocation and the open-complaint check across concurrent submissions.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('sango_complaint_create'))::text AS locked`;
      await this.validateAttachments(tx, userId, input.attachments);
      if (input.bookingId) {
        const openComplaint = await tx.complaint.findFirst({
          where: { bookingId: input.bookingId, status: { in: [...COMPLAINT_OPEN_STATUSES] } },
          select: { id: true },
        });
        if (openComplaint) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'CONFLICT',
            'Đơn này đã có khiếu nại đang được xử lý.',
          );
        }
      } else {
        const openGeneral = await tx.complaint.findFirst({
          where: {
            authorId: userId,
            venueId: input.venueId,
            bookingId: null,
            status: { in: [...COMPLAINT_OPEN_STATUSES] },
          },
          select: { id: true },
        });
        if (openGeneral) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'CONFLICT',
            'Bạn đã có khiếu nại đang được xử lý cho cụm sân này.',
          );
        }
      }
      const code = await this.nextComplaintCode(tx);
      const userRecord = !input.contactPhone
        ? await tx.user.findUnique({ where: { id: userId }, select: { phone: true } })
        : null;

      const complaint = await tx.complaint.create({
        data: {
          code,
          authorId: userId,
          venueId: input.venueId,
          bookingId: input.bookingId ?? null,
          type: input.type,
          title: input.title ?? null,
          content: input.content,
          desiredResolution: input.desiredResolution,
          requestedAmount:
            input.desiredResolution === 'PARTIAL_REFUND' ? (input.requestedAmount ?? null) : null,
          contactPhone: input.contactPhone ?? userRecord?.phone ?? null,
          firstResponseDueAt,
          dueAt,
          attachments: input.attachments?.length
            ? {
                create: input.attachments.map((file) => ({
                  url: file.url,
                  type: file.type,
                  size: file.size,
                  mimeType: file.mimeType,
                  fileName: file.fileName,
                })),
              }
            : undefined,
          events: {
            create: {
              actorId: userId,
              fromStatus: null,
              toStatus: 'OPEN',
              message: 'Khách gửi khiếu nại',
              isInternal: false,
            },
          },
        },
        include: complaintInclude,
      });
      await tx.complaintNotification.create({
        data: {
          complaintId: complaint.id,
          userId: complaint.venue.ownerId,
          message: `Khiếu nại mới ${complaint.code}`,
        },
      });
      return complaint;
    });

    this.eventEmitter.emit(AppEvents.ComplaintCreated, {
      complaintId: created.id,
    } satisfies ComplaintEventPayload);

    return toComplaintDto(created, { forCustomer: true });
  }

  async listMine(userId: string, query: MyComplaintsQuery): Promise<Paginated<ComplaintDto>> {
    const where: Prisma.ComplaintWhereInput = { authorId: userId };
    const { skip, take } = toSkipTake(query.page, query.pageSize);
    const [items, total] = await Promise.all([
      this.prisma.complaint.findMany({
        where,
        include: complaintInclude,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.complaint.count({ where }),
    ]);

    return paginate(
      items.map((item) => toComplaintDto(item, { forCustomer: true })),
      total,
      query.page,
      query.pageSize,
    );
  }

  async notifications(userId: string) {
    const [items, unread] = await Promise.all([
      this.prisma.complaintNotification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      this.prisma.complaintNotification.count({ where: { userId, readAt: null } }),
    ]);
    return {
      unread,
      items: items.map((item) => ({
        id: item.id,
        complaintId: item.complaintId,
        message: item.message,
        readAt: item.readAt?.toISOString() ?? null,
        createdAt: item.createdAt.toISOString(),
      })),
    };
  }

  async markNotificationsRead(userId: string) {
    await this.prisma.complaintNotification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { success: true };
  }

  async venueOptions(user: AuthUser) {
    return this.prisma.venue.findMany({
      where: user.role === 'OWNER' ? { ownerId: user.id } : {},
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  async manageList(user: AuthUser, query: AdminComplaintsQuery): Promise<Paginated<ComplaintDto>> {
    const where: Prisma.ComplaintWhereInput = {
      ...(user.role === 'OWNER' ? { venue: { ownerId: user.id } } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.venueId ? { venueId: query.venueId } : {}),
    };

    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: vnDateMinuteToUtc(query.from, 0) } : {}),
        ...(query.to ? { lt: vnDateMinuteToUtc(query.to, 1440) } : {}),
      };
    }

    if (query.q) {
      const q = query.q.trim();
      where.OR = [
        { code: { contains: q, mode: 'insensitive' } },
        { booking: { code: { contains: q, mode: 'insensitive' } } },
        { author: { fullName: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const { skip, take } = toSkipTake(query.page, query.pageSize);
    const [items, total] = await Promise.all([
      this.prisma.complaint.findMany({
        where,
        include: complaintInclude,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.complaint.count({ where }),
    ]);

    return paginate(
      items.map((item) => toComplaintDto(item)),
      total,
      query.page,
      query.pageSize,
    );
  }

  async getDetail(complaintId: string, user: AuthUser): Promise<ComplaintDetailDto> {
    const existing = await this.prisma.complaint.findUnique({
      where: { id: complaintId },
      include: complaintInclude,
    });
    if (!existing) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Khiếu nại không tồn tại');
    }

    const isCustomerOwner = user.role === 'CUSTOMER' && existing.authorId === user.id;
    const isVenueOwner = user.role === 'OWNER' && existing.venue.ownerId === user.id;
    const isAdmin = user.role === 'ADMIN';

    if (!isCustomerOwner && !isVenueOwner && !isAdmin) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Bạn không có quyền xem khiếu nại này',
      );
    }

    if (isCustomerOwner) {
      return toComplaintDetailDto(existing, [], { forCustomer: true });
    }

    const assignees = await this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        OR: [{ id: existing.venue.ownerId }, ...(isAdmin ? [{ role: 'ADMIN' as const }] : [])],
      },
      select: { id: true, fullName: true, role: true },
      orderBy: { fullName: 'asc' },
    });

    const assigneeOptions: ComplaintAssigneeOptionDto[] = assignees.map((person) => ({
      id: person.id,
      fullName: person.fullName,
      roleLabel: person.role === 'ADMIN' ? 'Quản trị viên' : 'Chủ sân',
    }));

    return toComplaintDetailDto(existing, assigneeOptions);
  }

  async manageUpdate(
    complaintId: string,
    user: AuthUser,
    input: UpdateComplaintInput,
  ): Promise<ComplaintDetailDto> {
    const existing = await this.prisma.complaint.findUnique({
      where: { id: complaintId },
      include: complaintInclude,
    });
    if (!existing) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Khiếu nại không tồn tại');
    }

    if (user.role === 'OWNER' && existing.venue.ownerId !== user.id) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Bạn không có quyền xử lý khiếu nại của cụm sân này',
      );
    }
    if (user.role === 'OWNER' && existing.appealCount >= 1) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Khiếu nại đã được khách hàng phản đối, chỉ quản trị viên mới có quyền xử lý.',
      );
    }

    const now = new Date();
    const isDraft = Boolean(input.isDraft);
    if (existing.status === 'RESOLVED' || existing.status === 'REJECTED') {
      throw new AppException(
        HttpStatus.CONFLICT,
        'INVALID_STATUS_TRANSITION',
        'Khiếu nại đã đóng, không thể tiếp tục xử lý.',
      );
    }

    if (input.assigneeId) {
      const assignee = await this.prisma.user.findFirst({
        where: {
          id: input.assigneeId,
          status: 'ACTIVE',
          OR: [
            { id: existing.venue.ownerId },
            ...(user.role === 'ADMIN' ? [{ role: 'ADMIN' as const }] : []),
          ],
        },
        select: { id: true },
      });
      if (!assignee)
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          'Người phụ trách không hợp lệ',
        );
    }

    if (!isDraft && input.status) {
      try {
        assertComplaintTransition(existing.status, input.status);
      } catch (error) {
        if (error instanceof InvalidComplaintTransitionError) {
          throw new AppException(HttpStatus.CONFLICT, 'INVALID_STATUS_TRANSITION', error.message);
        }
        throw error;
      }

      if (
        input.status === 'RESOLVED' &&
        (input.resolutionType === 'FULL_REFUND' || input.resolutionType === 'PARTIAL_REFUND')
      ) {
        if (!existing.booking) {
          throw new AppException(
            HttpStatus.BAD_REQUEST,
            'VALIDATION_ERROR',
            'Cần có đơn liên quan để ghi nhận hoàn tiền',
          );
        }
        const payment = existing.booking.payment;
        if (!payment?.paidAt) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'CONFLICT',
            'Chỉ có thể duyệt hoàn tiền cho đơn đã thanh toán online',
          );
        }
        const paidCap = Math.min(
          existing.booking.totalPrice,
          payment.receivedAmount ?? payment.amount,
        );
        const bookingRefunded =
          existing.booking.refundStatus !== 'NONE' ? (existing.booking.refundAmount ?? 0) : 0;
        const otherRefundAgg = await this.prisma.complaint.aggregate({
          where: {
            bookingId: existing.booking.id,
            id: { not: complaintId },
            status: 'RESOLVED',
            refundAmount: { not: null },
          },
          _sum: { refundAmount: true },
        });
        const otherComplaintRefunded = otherRefundAgg?._sum?.refundAmount ?? 0;
        const remainingRefundable = Math.max(0, paidCap - bookingRefunded - otherComplaintRefunded);
        if (remainingRefundable <= 0) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'CONFLICT',
            'Đơn đặt này đã được ghi nhận hoàn toàn bộ số tiền đã thanh toán',
          );
        }
        if ((input.refundAmount ?? 0) > remainingRefundable) {
          throw new AppException(
            HttpStatus.BAD_REQUEST,
            'VALIDATION_ERROR',
            'Số tiền hoàn không được vượt quá hạn mức còn lại có thể hoàn',
          );
        }
        if (input.resolutionType === 'FULL_REFUND' && input.refundAmount !== remainingRefundable) {
          throw new AppException(
            HttpStatus.BAD_REQUEST,
            'VALIDATION_ERROR',
            'Hoàn tiền toàn phần phải bằng toàn bộ số tiền còn lại có thể hoàn',
          );
        }
      }
    }

    const nextStatus = !isDraft && input.status ? input.status : existing.status;
    const isTerminal = nextStatus === 'RESOLVED' || nextStatus === 'REJECTED';
    const isRefundResolution =
      nextStatus === 'RESOLVED' &&
      (input.resolutionType === 'FULL_REFUND' || input.resolutionType === 'PARTIAL_REFUND');

    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.complaint.updateMany({
        where: { id: complaintId, status: existing.status, updatedAt: existing.updatedAt },
        data: {
          ...(isDraft ? { draftStatus: input.status ?? null } : { draftStatus: null }),
          ...(input.assigneeId !== undefined ? { handledById: input.assigneeId } : {}),
          ...(!isDraft
            ? {
                ...(input.status === 'RESOLVED'
                  ? {
                      resolutionType: input.resolutionType ?? null,
                      refundAmount: isRefundResolution ? (input.refundAmount ?? null) : null,
                    }
                  : input.status
                    ? { resolutionType: null, refundAmount: null }
                    : {}),
              }
            : {}),
          ...(input.adminResponse !== undefined
            ? isDraft
              ? { draftResponse: input.adminResponse }
              : { adminResponse: input.adminResponse, draftResponse: null }
            : {}),
          ...(input.rejectReason !== undefined
            ? isDraft
              ? { draftRejectReason: input.rejectReason }
              : { rejectReason: input.rejectReason, draftRejectReason: null }
            : {}),
          ...(input.internalNote !== undefined ? { internalNote: input.internalNote } : {}),
          ...(!isDraft && input.status
            ? {
                status: nextStatus,
                firstRespondedAt: existing.firstRespondedAt ?? now,
                resolvedAt: isTerminal ? now : null,
                refundStatus: isRefundResolution ? 'PENDING' : 'NONE',
              }
            : {}),
        },
      });
      if (changed.count !== 1)
        throw new AppException(
          HttpStatus.CONFLICT,
          'CONFLICT',
          'Khiếu nại đã được cập nhật, vui lòng tải lại.',
        );

      if (!isDraft && input.status) {
        const message =
          input.status === 'IN_PROGRESS'
            ? input.adminResponse || 'Đã tiếp nhận và chuyển sang Đang xử lý'
            : input.status === 'REJECTED'
              ? `Từ chối khiếu nại: ${input.rejectReason ?? ''}`
              : input.status === 'WAITING_CUSTOMER'
                ? `Yêu cầu khách bổ sung: ${input.adminResponse ?? ''}`
                : `Đã giải quyết: ${input.adminResponse ?? ''}`;

        await tx.complaintEvent.create({
          data: {
            complaintId,
            actorId: user.id,
            fromStatus: existing.status,
            toStatus: nextStatus,
            message,
            isInternal: false,
          },
        });
        await tx.complaintNotification.create({
          data: {
            complaintId,
            userId: existing.authorId,
            message: `Khiếu nại ${existing.code} đã được cập nhật`,
          },
        });
      }

      if (input.internalNote && input.internalNote !== existing.internalNote) {
        await tx.complaintEvent.create({
          data: {
            complaintId,
            actorId: user.id,
            fromStatus: existing.status,
            toStatus: nextStatus,
            message: `Ghi chú nội bộ: ${input.internalNote}`,
            isInternal: true,
          },
        });
      }
    });

    if (!isDraft && input.status) {
      this.eventEmitter.emit(AppEvents.ComplaintUpdated, {
        complaintId,
      } satisfies ComplaintEventPayload);
    }

    return this.getDetail(complaintId, user);
  }

  async appeal(
    complaintId: string,
    user: AuthUser,
    input: AppealComplaintInput,
  ): Promise<ComplaintDetailDto> {
    const existing = await this.prisma.complaint.findUnique({
      where: { id: complaintId },
      include: { venue: { select: { ownerId: true } } },
    });
    if (!existing) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Khiếu nại không tồn tại');
    }
    if (existing.authorId !== user.id) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Bạn không có quyền phản đối khiếu nại này',
      );
    }

    const now = new Date();
    if (
      !canAppealComplaint({
        status: existing.status,
        resolvedAt: existing.resolvedAt,
        appealCount: existing.appealCount,
        now,
      })
    ) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'CONFLICT',
        'Chỉ được phản đối 1 lần trong vòng 3 ngày sau khi khiếu nại được giải quyết hoặc từ chối',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('sango_complaint_create'))::text AS locked`;
      if (existing.bookingId) {
        const otherOpen = await tx.complaint.findFirst({
          where: {
            bookingId: existing.bookingId,
            id: { not: complaintId },
            status: { in: [...COMPLAINT_OPEN_STATUSES] },
          },
          select: { id: true },
        });
        if (otherOpen)
          throw new AppException(
            HttpStatus.CONFLICT,
            'CONFLICT',
            'Đơn này đã có khiếu nại đang được xử lý.',
          );
      }
      const changed = await tx.complaint.updateMany({
        where: {
          id: complaintId,
          status: existing.status,
          appealCount: 0,
          resolvedAt: existing.resolvedAt,
        },
        data: {
          status: 'OPEN',
          appealCount: existing.appealCount + 1,
          appealedAt: now,
          resolvedAt: null,
          resolutionType: null,
          refundAmount: null,
          refundStatus: existing.refundStatus === 'COMPLETED' ? 'COMPLETED' : 'NONE',
          draftStatus: null,
          draftResponse: null,
          draftRejectReason: null,
        },
      });
      if (changed.count !== 1)
        throw new AppException(
          HttpStatus.CONFLICT,
          'CONFLICT',
          'Khiếu nại đã được cập nhật, vui lòng tải lại.',
        );
      await tx.complaintEvent.create({
        data: {
          complaintId,
          actorId: user.id,
          fromStatus: existing.status,
          toStatus: 'OPEN',
          message: `Khách phản đối kết quả và mở lại khiếu nại: ${input.reason}`,
          isInternal: false,
        },
      });
      const activeAdmins = await tx.user.findMany({
        where: { role: 'ADMIN', status: 'ACTIVE' },
        select: { id: true },
      });
      const recipientIds = new Set<string>([
        existing.venue.ownerId,
        ...(Array.isArray(activeAdmins) ? activeAdmins.map((admin) => admin.id) : []),
      ]);
      for (const recipientId of recipientIds) {
        await tx.complaintNotification.create({
          data: {
            complaintId,
            userId: recipientId,
            message: `Khách đã phản đối kết quả khiếu nại ${existing.code}`,
          },
        });
      }
    });

    this.eventEmitter.emit(AppEvents.ComplaintAppealed, {
      complaintId,
    } satisfies ComplaintEventPayload);

    return this.getDetail(complaintId, user);
  }

  async supplement(
    complaintId: string,
    user: AuthUser,
    input: SupplementComplaintInput,
  ): Promise<ComplaintDetailDto> {
    const existing = await this.prisma.complaint.findUnique({
      where: { id: complaintId },
      include: { _count: { select: { attachments: true } }, venue: { select: { ownerId: true } } },
    });
    if (!existing) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Khiếu nại không tồn tại');
    }
    if (existing.authorId !== user.id) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Bạn không có quyền bổ sung khiếu nại này',
      );
    }
    if (existing.status !== 'WAITING_CUSTOMER') {
      throw new AppException(
        HttpStatus.CONFLICT,
        'INVALID_STATUS_TRANSITION',
        'Chỉ có thể bổ sung thông tin khi khiếu nại đang ở trạng thái Chờ khách bổ sung',
      );
    }
    if (existing._count.attachments + (input.attachments?.length ?? 0) > 5)
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Tối đa 5 tệp minh chứng cho mỗi khiếu nại',
      );

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('sango_complaint_create'))::text AS locked`;
      await this.validateAttachments(tx, user.id, input.attachments);
      if (input.attachments?.length) {
        await tx.complaintAttachment.createMany({
          data: input.attachments.map((file) => ({
            complaintId,
            url: file.url,
            type: file.type,
            size: file.size,
            mimeType: file.mimeType,
            fileName: file.fileName,
          })),
        });
      }
      const changed = await tx.complaint.updateMany({
        where: { id: complaintId, status: 'WAITING_CUSTOMER', updatedAt: existing.updatedAt },
        data: { status: 'IN_PROGRESS' },
      });
      if (changed.count !== 1)
        throw new AppException(
          HttpStatus.CONFLICT,
          'CONFLICT',
          'Khiếu nại đã được cập nhật, vui lòng tải lại.',
        );
      await tx.complaintEvent.create({
        data: {
          complaintId,
          actorId: user.id,
          fromStatus: 'WAITING_CUSTOMER',
          toStatus: 'IN_PROGRESS',
          message: `Khách đã bổ sung thông tin: ${input.content}`,
          isInternal: false,
        },
      });
      await tx.complaintNotification.create({
        data: {
          complaintId,
          userId: existing.venue.ownerId,
          message: `Khách đã bổ sung thông tin khiếu nại ${existing.code}`,
        },
      });
    });

    this.eventEmitter.emit(AppEvents.ComplaintSupplemented, {
      complaintId,
    } satisfies ComplaintEventPayload);

    return this.getDetail(complaintId, user);
  }
}
