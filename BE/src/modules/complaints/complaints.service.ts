import { HttpStatus, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Prisma } from '@prisma/client';
import {
  COMPLAINT_TRANSITIONS,
  type AdminComplaintsQuery,
  type AdminUpdateComplaintInput,
  type ComplaintDto,
  type CreateComplaintInput,
  type MyComplaintsQuery,
  type Paginated,
} from '@sango/shared';
import { AppEvents, type ComplaintUpdatedPayload } from '../../common/events/app-events';
import { AppException } from '../../common/exceptions/app.exception';
import { paginate, toSkipTake } from '../../common/utils/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { complaintInclude, toComplaintDto } from './complaints.mapper';

@Injectable()
export class ComplaintsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async create(userId: string, input: CreateComplaintInput): Promise<ComplaintDto> {
    const venue = await this.prisma.venue.findUnique({
      where: { id: input.venueId },
      select: { id: true, status: true },
    });
    if (!venue || (!input.bookingId && venue.status !== 'ACTIVE')) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Cụm sân không tồn tại');
    }

    if (input.bookingId) {
      const bookingId = input.bookingId;
      const created = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId} FOR UPDATE`;
        const booking = await tx.booking.findUnique({
          where: { id: bookingId },
          include: { court: { select: { venueId: true } } },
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

        const existingOpen = await tx.complaint.findFirst({
          where: {
            bookingId,
            status: { in: ['OPEN', 'IN_PROGRESS'] },
          },
          select: { id: true },
        });
        if (existingOpen) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'CONFLICT',
            'Đơn đặt sân này đã có khiếu nại đang được xử lý',
          );
        }

        return tx.complaint.create({
          data: {
            authorId: userId,
            venueId: input.venueId,
            bookingId,
            title: input.title,
            content: input.content,
          },
          include: complaintInclude,
        });
      });

      return toComplaintDto(created);
    }

    const created = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      const existingGeneralOpen = await tx.complaint.findFirst({
        where: {
          authorId: userId,
          venueId: input.venueId,
          bookingId: null,
          status: { in: ['OPEN', 'IN_PROGRESS'] },
        },
        select: { id: true },
      });
      if (existingGeneralOpen) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'CONFLICT',
          'Bạn đã có khiếu nại đang được xử lý cho cụm sân này',
        );
      }

      return tx.complaint.create({
        data: {
          authorId: userId,
          venueId: input.venueId,
          bookingId: null,
          title: input.title,
          content: input.content,
        },
        include: complaintInclude,
      });
    });

    return toComplaintDto(created);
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

    return paginate(items.map(toComplaintDto), total, query.page, query.pageSize);
  }

  async listForOwner(
    ownerId: string,
    query: AdminComplaintsQuery,
  ): Promise<Paginated<ComplaintDto>> {
    const where: Prisma.ComplaintWhereInput = {
      venue: { ownerId },
      ...(query.status ? { status: query.status } : {}),
    };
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

    return paginate(items.map(toComplaintDto), total, query.page, query.pageSize);
  }

  async adminList(query: AdminComplaintsQuery): Promise<Paginated<ComplaintDto>> {
    const where: Prisma.ComplaintWhereInput = {
      ...(query.status ? { status: query.status } : {}),
    };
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

    return paginate(items.map(toComplaintDto), total, query.page, query.pageSize);
  }

  async adminUpdate(
    complaintId: string,
    adminId: string,
    input: AdminUpdateComplaintInput,
  ): Promise<ComplaintDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.complaint.findUnique({
        where: { id: complaintId },
      });
      if (!existing) {
        throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Khiếu nại không tồn tại');
      }

      const allowedNext = COMPLAINT_TRANSITIONS[existing.status];
      const isUpdatingInProgress =
        existing.status === 'IN_PROGRESS' && input.status === 'IN_PROGRESS';
      if (!isUpdatingInProgress && !allowedNext.includes(input.status)) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'INVALID_STATUS_TRANSITION',
          `Không thể chuyển khiếu nại từ ${existing.status} sang ${input.status}`,
        );
      }

      const trimmedResponse = input.adminResponse?.trim();
      const nextAdminResponse =
        trimmedResponse && trimmedResponse.length > 0 ? trimmedResponse : existing.adminResponse;
      const isResolved = input.status === 'RESOLVED' || input.status === 'REJECTED';

      const result = await tx.complaint.updateMany({
        where: { id: complaintId, status: existing.status },
        data: {
          status: input.status,
          adminResponse: nextAdminResponse,
          handledById: adminId,
          resolvedAt: isResolved ? new Date() : null,
        },
      });
      if (result.count === 0) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'INVALID_STATUS_TRANSITION',
          'Trạng thái khiếu nại vừa được thay đổi, vui lòng tải lại',
        );
      }

      return tx.complaint.findUniqueOrThrow({
        where: { id: complaintId },
        include: complaintInclude,
      });
    });

    this.eventEmitter.emit(AppEvents.ComplaintUpdated, {
      complaintId,
    } satisfies ComplaintUpdatedPayload);

    return toComplaintDto(updated);
  }
}
