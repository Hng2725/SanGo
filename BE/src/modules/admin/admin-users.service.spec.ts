import { HttpStatus } from '@nestjs/common';
import type { User } from '@prisma/client';
import type { AuthUser } from '@sango/shared';
import { AppEvents } from '../../common/events/app-events';
import { AdminUsersService } from './admin-users.service';

const actor: AuthUser = {
  id: 'admin1',
  email: 'admin@sango.vn',
  fullName: 'Admin',
  role: 'ADMIN',
  ownerStatus: 'NONE',
};
const owner: User = {
  id: 'owner1',
  email: 'owner@sango.vn',
  passwordHash: 'secret',
  fullName: 'Owner',
  phone: null,
  role: 'OWNER',
  status: 'ACTIVE',
  ownerStatus: 'PENDING',
  ownerNote: null,
  tokenVersion: 0,
  passwordResetTokenHash: null,
  passwordResetExpiresAt: null,
  createdAt: new Date('2026-11-17T00:00:00Z'),
  updatedAt: new Date('2026-11-17T00:00:00Z'),
};

describe('AdminUsersService', () => {
  const prisma = {
    user: { findUnique: jest.fn(), update: jest.fn(), findMany: jest.fn(), count: jest.fn() },
    venue: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    auditLog: { create: jest.fn(), findMany: jest.fn(), count: jest.fn() },
    $transaction: jest.fn(),
  };
  const events = { emit: jest.fn() };
  const service = new AdminUsersService(prisma as never, events as never);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((arg: unknown) => {
      if (typeof arg === 'function') {
        return (arg as (tx: typeof prisma) => Promise<unknown>)(prisma);
      }
      return Promise.all(arg as Promise<unknown>[]);
    });
  });

  it('requires ADMIN in the service even without a controller guard', async () => {
    await expect(service.counts({ ...actor, role: 'CUSTOMER' })).rejects.toMatchObject({
      status: HttpStatus.FORBIDDEN,
    });
  });

  it('paginates and removes password hashes', async () => {
    prisma.$transaction.mockResolvedValueOnce([[owner], 1]);
    const result = await service.list(actor, { page: 2, pageSize: 20, sort: 'newest' });
    expect(result).toMatchObject({ page: 2, total: 1, totalPages: 1 });
    expect(result.items[0]).not.toHaveProperty('passwordHash');
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 20, take: 20 }),
    );
  });

  it('does not allow self-lock or locking another admin', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce({ ...owner, id: actor.id })
      .mockResolvedValueOnce({ ...owner, role: 'ADMIN' });
    await expect(service.status(actor, actor.id, { status: 'LOCKED' })).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
    });
    await expect(service.status(actor, 'other', { status: 'LOCKED' })).rejects.toMatchObject({
      status: HttpStatus.FORBIDDEN,
    });
  });

  it('hides active venues, writes AuditLog, and emits AccountStatusChanged when locking an OWNER', async () => {
    prisma.user.findUnique.mockResolvedValue(owner);
    prisma.user.update.mockResolvedValue({ ...owner, status: 'LOCKED' });
    prisma.venue.updateMany.mockResolvedValue({ count: 2 });
    prisma.auditLog.create.mockResolvedValue({ id: 'log1' });

    const result = await service.status(actor, owner.id, {
      status: 'LOCKED',
      reason: 'Vi phạm quy định',
    });

    expect(result.status).toBe('LOCKED');
    expect(prisma.venue.updateMany).toHaveBeenCalledWith({
      where: { ownerId: owner.id, status: 'ACTIVE' },
      data: { status: 'HIDDEN' },
    });
    expect((prisma.auditLog.create.mock.calls as Array<[unknown]>)[0]?.[0]).toMatchObject({
      data: {
        actorId: actor.id,
        action: 'USER_STATUS_UPDATED',
        targetType: 'USER',
        targetId: owner.id,
        reason: 'Vi phạm quy định',
      },
    });
    expect(events.emit).toHaveBeenCalledWith(AppEvents.AccountStatusChanged, {
      userId: owner.id,
      status: 'LOCKED',
      reason: 'Vi phạm quy định',
    });
  });

  it('approves a pending owner, writes AuditLog, and emits an event after update', async () => {
    prisma.user.findUnique.mockResolvedValue(owner);
    prisma.user.update.mockResolvedValue({ ...owner, ownerStatus: 'APPROVED' });
    prisma.auditLog.create.mockResolvedValue({ id: 'log1' });

    const result = await service.approve(actor, owner.id, { decision: 'APPROVED' });

    expect(result.ownerStatus).toBe('APPROVED');
    expect((prisma.auditLog.create.mock.calls as Array<[unknown]>)[0]?.[0]).toMatchObject({
      data: {
        actorId: actor.id,
        action: 'OWNER_APPROVAL_UPDATED',
        targetId: owner.id,
      },
    });
    expect(events.emit).toHaveBeenCalledWith('owner.approved', {
      userId: owner.id,
      note: undefined,
    });
  });

  it('blocks duplicate approval and approving a locked owner with 409 INVALID_STATUS_TRANSITION', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce({ ...owner, status: 'LOCKED' })
      .mockResolvedValueOnce({ ...owner, ownerStatus: 'APPROVED' })
      .mockResolvedValueOnce({ ...owner, ownerStatus: 'REJECTED' });

    await expect(service.approve(actor, owner.id, { decision: 'APPROVED' })).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: 'INVALID_STATUS_TRANSITION' },
    });
    await expect(service.approve(actor, owner.id, { decision: 'APPROVED' })).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: 'INVALID_STATUS_TRANSITION' },
    });
    await expect(
      service.approve(actor, owner.id, { decision: 'REJECTED', note: 'Trùng lặp' }),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: 'INVALID_STATUS_TRANSITION' },
    });
  });

  it('hides active venues and records AuditLog when revoking an APPROVED owner with note', async () => {
    prisma.user.findUnique.mockResolvedValue({ ...owner, ownerStatus: 'APPROVED' });
    prisma.user.update.mockResolvedValue({
      ...owner,
      ownerStatus: 'REJECTED',
      ownerNote: 'Thu hồi do khiếu nại',
    });
    prisma.venue.updateMany.mockResolvedValue({ count: 1 });
    prisma.auditLog.create.mockResolvedValue({ id: 'log2' });

    const result = await service.approve(actor, owner.id, {
      decision: 'REJECTED',
      note: 'Thu hồi do khiếu nại',
    });

    expect(result.ownerStatus).toBe('REJECTED');
    expect(prisma.venue.updateMany).toHaveBeenCalledWith({
      where: { ownerId: owner.id, status: 'ACTIVE' },
      data: { status: 'HIDDEN' },
    });
    expect((prisma.auditLog.create.mock.calls as Array<[unknown]>)[0]?.[0]).toMatchObject({
      data: {
        action: 'OWNER_APPROVAL_UPDATED',
        reason: 'Thu hồi do khiếu nại',
      },
    });
  });

  it('hides and reopens venues with AuditLog and blocks reopening if owner is locked', async () => {
    prisma.venue.findUnique.mockResolvedValueOnce({ id: 'v1', status: 'ACTIVE' });
    prisma.venue.update.mockResolvedValueOnce({ id: 'v1', status: 'HIDDEN' });
    prisma.auditLog.create.mockResolvedValue({ id: 'log3' });

    await expect(service.hideVenue(actor, 'v1', 'Bảo trì khẩn')).resolves.toEqual({
      id: 'v1',
      status: 'HIDDEN',
    });
    expect((prisma.auditLog.create.mock.calls as Array<[unknown]>)[0]?.[0]).toMatchObject({
      data: {
        action: 'VENUE_HIDDEN',
        targetType: 'VENUE',
        targetId: 'v1',
        reason: 'Bảo trì khẩn',
      },
    });

    prisma.venue.findUnique.mockResolvedValueOnce({
      id: 'v1',
      status: 'HIDDEN',
      owner: { status: 'LOCKED', ownerStatus: 'APPROVED' },
    });
    await expect(service.reopenVenue(actor, 'v1')).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
    });

    prisma.venue.findUnique.mockResolvedValueOnce({
      id: 'v1',
      status: 'HIDDEN',
      owner: { status: 'ACTIVE', ownerStatus: 'APPROVED' },
    });
    prisma.venue.update.mockResolvedValueOnce({ id: 'v1', status: 'ACTIVE' });
    await expect(service.reopenVenue(actor, 'v1')).resolves.toEqual({
      id: 'v1',
      status: 'ACTIVE',
    });
  });

  it('lists paginated audit logs', async () => {
    prisma.$transaction.mockResolvedValueOnce([
      [
        {
          id: 'log1',
          actorId: actor.id,
          actor: { id: actor.id, fullName: 'Admin', email: 'admin@sango.vn' },
          action: 'USER_STATUS_UPDATED',
          targetType: 'USER',
          targetId: owner.id,
          reason: 'Vi phạm',
          metadata: { nextStatus: 'LOCKED' },
          createdAt: new Date('2026-11-20T00:00:00Z'),
        },
      ],
      1,
    ]);
    const result = await service.listAuditLogs(actor, { page: 1, pageSize: 20 });
    expect(result.total).toBe(1);
    expect(result.items[0]?.createdAt).toBe('2026-11-20T00:00:00.000Z');
  });
});
