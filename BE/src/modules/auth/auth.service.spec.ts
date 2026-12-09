import { createHash } from 'node:crypto';
import { HttpStatus } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import { PrismaClient, type User } from '@prisma/client';
import { hash } from 'bcryptjs';
import { mockDeep } from 'jest-mock-extended';
import { AppEvents, type PasswordResetEventPayload } from '../../common/events/app-events';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';

const baseUser: User = {
  id: 'u1',
  email: 'owner@sango.vn',
  fullName: 'Owner One',
  phone: null,
  passwordHash: 'hash',
  role: 'OWNER',
  status: 'ACTIVE',
  ownerStatus: 'PENDING',
  ownerNote: null,
  tokenVersion: 2,
  passwordResetTokenHash: null,
  passwordResetExpiresAt: null,
  createdAt: new Date('2026-11-20T00:00:00Z'),
  updatedAt: new Date('2026-11-20T00:00:00Z'),
};

describe('AuthService', () => {
  const prisma = mockDeep<PrismaClient>();
  const signAsync = jest.fn<Promise<string>, [Record<string, unknown>]>();
  const emit = jest.fn<boolean, [string, unknown]>();
  const jwt = { signAsync } as unknown as JwtService;
  const events = { emit } as unknown as EventEmitter2;
  const users = new UsersService(prisma as never);
  const service = new AuthService(users, jwt, events);

  beforeEach(() => {
    jest.clearAllMocks();
    signAsync.mockResolvedValue('token');
  });

  it('registers owners as pending, includes tokenVersion in JWT, and excludes password from response', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({ ...baseUser, tokenVersion: 0 });
    const result = await service.register({
      email: 'OWNER@SANGO.VN',
      fullName: 'Owner One',
      password: 'Secret123',
      confirmPassword: 'Secret123',
      role: 'OWNER',
    });
    expect(result.user.email).toBe('owner@sango.vn');
    expect(result.user.ownerStatus).toBe('PENDING');
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(signAsync).toHaveBeenCalledWith({
      sub: 'u1',
      role: 'OWNER',
      tokenVersion: 0,
    });
    expect(prisma.user.create.mock.calls[0]?.[0].data).toMatchObject({
      email: 'owner@sango.vn',
      fullName: 'Owner One',
      role: 'OWNER',
      ownerStatus: 'PENDING',
    });
  });

  it('rejects duplicate emails', async () => {
    prisma.user.findUnique.mockResolvedValue(baseUser);
    await expect(
      service.register({
        email: 'owner@sango.vn',
        fullName: 'Owner One',
        password: 'Secret123',
        confirmPassword: 'Secret123',
        role: 'OWNER',
      }),
    ).rejects.toMatchObject({ status: HttpStatus.CONFLICT });
  });

  it('returns invalid-credentials for an unknown email', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(
      service.login({ email: 'missing@sango.vn', password: 'bad' }),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });
  });

  it('returns 401 INVALID_CREDENTIALS for a locked account when password is wrong', async () => {
    const passwordHash = await hash('CorrectPass1', 4);
    prisma.user.findUnique.mockResolvedValue({
      ...baseUser,
      status: 'LOCKED',
      passwordHash,
    });
    await expect(
      service.login({ email: 'locked@sango.vn', password: 'WrongPassword1' }),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });
  });

  it('rejects a locked account with 403 ACCOUNT_LOCKED only after password matches', async () => {
    const passwordHash = await hash('Secret123', 4);
    prisma.user.findUnique.mockResolvedValue({
      ...baseUser,
      status: 'LOCKED',
      passwordHash,
    });
    await expect(
      service.login({ email: 'locked@sango.vn', password: 'Secret123' }),
    ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });
  });

  it('signs JWT with current tokenVersion on valid login', async () => {
    const passwordHash = await hash('Secret123', 4);
    prisma.user.findUnique.mockResolvedValue({ ...baseUser, passwordHash, tokenVersion: 5 });
    await service.login({ email: 'owner@sango.vn', password: 'Secret123' });
    expect(signAsync).toHaveBeenCalledWith({
      sub: 'u1',
      role: 'OWNER',
      tokenVersion: 5,
    });
  });

  it('increments tokenVersion on logout', async () => {
    prisma.user.update.mockResolvedValue({ ...baseUser, tokenVersion: 3 });
    await expect(service.logout('u1')).resolves.toEqual({ loggedOut: true });
    expect(prisma.user.update.mock.calls[0]?.[0]).toEqual({
      where: { id: 'u1' },
      data: { tokenVersion: { increment: 1 } },
    });
  });

  it('stores SHA-256 reset hash and emits PasswordResetRequested for active user', async () => {
    prisma.user.findUnique.mockResolvedValue(baseUser);
    prisma.user.update.mockResolvedValue(baseUser);
    const result = await service.forgotPassword({ email: 'OWNER@SANGO.VN' });
    expect(result).toEqual({ sent: true });
    expect(emit).toHaveBeenCalledTimes(1);
    const [eventName, rawPayload] = emit.mock.calls[0] ?? [];
    expect(eventName).toBe(AppEvents.PasswordResetRequested);
    const payload = rawPayload as PasswordResetEventPayload;
    expect(payload.email).toBe('owner@sango.vn');
    expect(payload.fullName).toBe('Owner One');
    expect(payload.token).toMatch(/^[0-9a-f]{64}$/);
    const expectedHash = createHash('sha256').update(payload.token).digest('hex');
    const updateArg = prisma.user.update.mock.calls[0]?.[0];
    expect(updateArg?.where).toEqual({ id: 'u1' });
    expect(updateArg?.data.passwordResetTokenHash).toBe(expectedHash);
    expect(updateArg?.data.passwordResetExpiresAt).toBeInstanceOf(Date);
  });

  it('returns generic success without emitting for unknown email in forgotPassword', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(service.forgotPassword({ email: 'unknown@sango.vn' })).resolves.toEqual({
      sent: true,
    });
    expect(emit).not.toHaveBeenCalled();
    expect(prisma.user.update.mock.calls).toHaveLength(0);
  });

  it('resets password, clears reset fields, and increments tokenVersion', async () => {
    const token = 'a'.repeat(64);
    const tokenHash = createHash('sha256').update(token).digest('hex');
    prisma.user.findUnique.mockResolvedValue({
      ...baseUser,
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: new Date(Date.now() + 60_000),
    });
    prisma.user.updateMany.mockResolvedValue({ count: 1 });
    await expect(
      service.resetPassword({
        email: 'owner@sango.vn',
        token,
        newPassword: 'NewPassword1',
      }),
    ).resolves.toEqual({ reset: true });
    const updateManyArg = prisma.user.updateMany.mock.calls[0]?.[0];
    expect(updateManyArg?.where).toMatchObject({
      id: 'u1',
      status: 'ACTIVE',
      passwordResetTokenHash: tokenHash,
    });
    expect(updateManyArg?.data).toMatchObject({
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
      tokenVersion: { increment: 1 },
    });
    expect(typeof updateManyArg?.data.passwordHash).toBe('string');
  });

  it('rejects expired or mismatched reset tokens', async () => {
    const token = 'b'.repeat(64);
    const tokenHash = createHash('sha256').update(token).digest('hex');
    prisma.user.findUnique.mockResolvedValue({
      ...baseUser,
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: new Date(Date.now() - 1000),
    });
    await expect(
      service.resetPassword({
        email: 'owner@sango.vn',
        token,
        newPassword: 'NewPassword1',
      }),
    ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
  });

  it('increments tokenVersion when changing password in UsersService', async () => {
    const passwordHash = await hash('OldPass123', 4);
    prisma.user.findUnique.mockResolvedValue({ ...baseUser, passwordHash });
    prisma.user.update.mockResolvedValue({ ...baseUser, tokenVersion: 3 });
    await expect(
      users.changePassword('u1', { currentPassword: 'OldPass123', newPassword: 'NewPass123' }),
    ).resolves.toEqual({ changed: true });
    const updateArg = prisma.user.update.mock.calls[0]?.[0];
    expect(updateArg?.where).toEqual({ id: 'u1' });
    expect(updateArg?.data).toMatchObject({ tokenVersion: { increment: 1 } });
    expect(typeof updateArg?.data.passwordHash).toBe('string');
  });
});
