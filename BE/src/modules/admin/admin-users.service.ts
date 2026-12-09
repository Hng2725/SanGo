import { HttpStatus, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Prisma } from '@prisma/client';
import type {
  AdminUserQuery,
  AuthUser,
  OwnerApprovalInput,
  UpdateUserStatusInput,
} from '@sango/shared';
import { AppEvents } from '../../common/events/app-events';
import { AppException } from '../../common/exceptions/app.exception';
import { paginate, toSkipTake } from '../../common/utils/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { toUserDto } from '../users/users.mapper';

export interface AuditLogQuery {
  page: number;
  pageSize: number;
  targetType?: string;
  targetId?: string;
  action?: string;
}

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
  ) {}
  private assertAdmin(actor: AuthUser): void {
    if (actor.role !== 'ADMIN')
      throw new AppException(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'Chỉ quản trị viên được thực hiện');
  }
  async list(actor: AuthUser, query: AdminUserQuery) {
    this.assertAdmin(actor);
    const where: Prisma.UserWhereInput = {
      role: query.role,
      status: query.status,
      ownerStatus: query.ownerStatus,
      ...(query.q
        ? {
            OR: [
              { fullName: { contains: query.q, mode: 'insensitive' } },
              { email: { contains: query.q, mode: 'insensitive' } },
              { phone: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.UserOrderByWithRelationInput =
      query.sort === 'name'
        ? { fullName: 'asc' }
        : { createdAt: query.sort === 'oldest' ? 'asc' : 'desc' };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({ where, orderBy, ...toSkipTake(query.page, query.pageSize) }),
      this.prisma.user.count({ where }),
    ]);
    return paginate(items.map(toUserDto), total, query.page, query.pageSize);
  }
  async counts(actor: AuthUser) {
    this.assertAdmin(actor);
    const [all, customers, owners, pendingOwners, locked] = await this.prisma.$transaction([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { role: 'CUSTOMER' } }),
      this.prisma.user.count({ where: { role: 'OWNER' } }),
      this.prisma.user.count({
        where: { role: 'OWNER', status: 'ACTIVE', ownerStatus: 'PENDING' },
      }),
      this.prisma.user.count({ where: { status: 'LOCKED' } }),
    ]);
    return { all, customers, owners, pendingOwners, locked };
  }
  async status(actor: AuthUser, id: string, input: UpdateUserStatusInput) {
    this.assertAdmin(actor);
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user)
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Không tìm thấy người dùng');
    if (id === actor.id && input.status === 'LOCKED')
      throw new AppException(HttpStatus.CONFLICT, 'CONFLICT', 'Không thể tự khóa tài khoản');
    if (user.role === 'ADMIN' && input.status === 'LOCKED')
      throw new AppException(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'Không thể khóa quản trị viên');
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.user.update({ where: { id }, data: { status: input.status } });
      let hiddenVenuesCount: number | undefined;
      if (input.status === 'LOCKED' && user.role === 'OWNER') {
        const hidden = await tx.venue.updateMany({
          where: { ownerId: id, status: 'ACTIVE' },
          data: { status: 'HIDDEN' },
        });
        hiddenVenuesCount = hidden.count;
      }
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'USER_STATUS_UPDATED',
          targetType: 'USER',
          targetId: id,
          reason: input.reason ?? null,
          metadata: {
            previousStatus: user.status,
            nextStatus: input.status,
            ...(hiddenVenuesCount !== undefined ? { hiddenVenuesCount } : {}),
          },
        },
      });
      return saved;
    });
    this.events.emit(AppEvents.AccountStatusChanged, {
      userId: id,
      status: input.status,
      reason: input.reason,
    });
    return toUserDto(updated);
  }
  async approve(actor: AuthUser, id: string, input: OwnerApprovalInput) {
    this.assertAdmin(actor);
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user)
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Không tìm thấy người dùng');
    if (user.role !== 'OWNER')
      throw new AppException(HttpStatus.CONFLICT, 'CONFLICT', 'Tài khoản không phải chủ sân');
    if (user.status === 'LOCKED') {
      throw new AppException(
        HttpStatus.CONFLICT,
        'INVALID_STATUS_TRANSITION',
        'Không thể xét duyệt tài khoản đang bị khóa',
      );
    }
    if (user.ownerStatus === input.decision) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'INVALID_STATUS_TRANSITION',
        input.decision === 'APPROVED'
          ? 'Tài khoản chủ sân đã được duyệt trước đó'
          : 'Tài khoản chủ sân đã bị từ chối trước đó',
      );
    }
    const revokingApprovedOwner = user.ownerStatus === 'APPROVED' && input.decision === 'REJECTED';
    if (revokingApprovedOwner && !input.note?.trim()) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'INVALID_STATUS_TRANSITION',
        'Cần nêu lý do khi thu hồi quyền chủ sân đã được duyệt',
      );
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.user.update({
        where: { id },
        data: {
          ownerStatus: input.decision,
          ownerNote: input.decision === 'REJECTED' ? (input.note ?? null) : null,
        },
      });
      let hiddenVenuesCount: number | undefined;
      if (revokingApprovedOwner) {
        const hidden = await tx.venue.updateMany({
          where: { ownerId: id, status: 'ACTIVE' },
          data: { status: 'HIDDEN' },
        });
        hiddenVenuesCount = hidden.count;
      }
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'OWNER_APPROVAL_UPDATED',
          targetType: 'USER',
          targetId: id,
          reason: input.note ?? null,
          metadata: {
            previousOwnerStatus: user.ownerStatus,
            nextOwnerStatus: input.decision,
            ...(hiddenVenuesCount !== undefined ? { hiddenVenuesCount } : {}),
          },
        },
      });
      return saved;
    });
    this.events.emit(
      input.decision === 'APPROVED' ? AppEvents.OwnerApproved : AppEvents.OwnerRejected,
      { userId: id, note: input.note },
    );
    return toUserDto(updated);
  }
  async listAuditLogs(actor: AuthUser, query: AuditLogQuery) {
    this.assertAdmin(actor);
    const where: Prisma.AuditLogWhereInput = {
      ...(query.targetType ? { targetType: query.targetType } : {}),
      ...(query.targetId ? { targetId: query.targetId } : {}),
      ...(query.action ? { action: query.action } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: { actor: { select: { id: true, fullName: true, email: true } } },
        ...toSkipTake(query.page, query.pageSize),
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return paginate(
      items.map((item) => ({
        id: item.id,
        actorId: item.actorId,
        actor: item.actor,
        action: item.action,
        targetType: item.targetType,
        targetId: item.targetId,
        reason: item.reason,
        metadata: item.metadata,
        createdAt: item.createdAt.toISOString(),
      })),
      total,
      query.page,
      query.pageSize,
    );
  }
  async hideVenue(actor: AuthUser, venueId: string, reason?: string) {
    this.assertAdmin(actor);
    const venue = await this.prisma.venue.findUnique({ where: { id: venueId } });
    if (!venue) throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Không tìm thấy cụm sân');
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.venue.update({
        where: { id: venueId },
        data: { status: 'HIDDEN' },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'VENUE_HIDDEN',
          targetType: 'VENUE',
          targetId: venueId,
          reason: reason ?? null,
          metadata: { previousStatus: venue.status, nextStatus: 'HIDDEN' },
        },
      });
      return saved;
    });
    return { id: updated.id, status: updated.status };
  }
  async reopenVenue(actor: AuthUser, venueId: string) {
    this.assertAdmin(actor);
    const venue = await this.prisma.venue.findUnique({
      where: { id: venueId },
      include: { owner: { select: { status: true, ownerStatus: true } } },
    });
    if (!venue) throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Không tìm thấy cụm sân');
    if (venue.owner.status !== 'ACTIVE' || venue.owner.ownerStatus !== 'APPROVED') {
      throw new AppException(
        HttpStatus.CONFLICT,
        'CONFLICT',
        'Không thể mở lại cụm sân khi tài khoản chủ sân đang bị khóa hoặc chưa được duyệt',
      );
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.venue.update({
        where: { id: venueId },
        data: { status: 'ACTIVE' },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'VENUE_REOPENED',
          targetType: 'VENUE',
          targetId: venueId,
          reason: null,
          metadata: { previousStatus: venue.status, nextStatus: 'ACTIVE' },
        },
      });
      return saved;
    });
    return { id: updated.id, status: updated.status };
  }
}
