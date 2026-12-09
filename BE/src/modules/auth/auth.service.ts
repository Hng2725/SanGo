import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import type { User } from '@prisma/client';
import type {
  AuthResponse,
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  UserDto,
} from '@sango/shared';
import { compare, hash } from 'bcryptjs';
import { AppEvents } from '../../common/events/app-events';
import { AppException } from '../../common/exceptions/app.exception';
import { isPrismaUniqueError } from '../../common/utils/prisma-errors';
import { UsersService } from '../users/users.service';

const DUMMY_PASSWORD_HASH = '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
const PASSWORD_RESET_TTL_MS = 15 * 60 * 1000;

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function safeEqualHex(left: string, right: string): boolean {
  const leftBuf = Buffer.from(left, 'utf8');
  const rightBuf = Buffer.from(right, 'utf8');
  return leftBuf.length === rightBuf.length && timingSafeEqual(leftBuf, rightBuf);
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly events: EventEmitter2,
  ) {}

  private async response(user: User): Promise<AuthResponse> {
    const dto = this.users.toUserDto(user);
    return {
      user: dto,
      accessToken: await this.jwt.signAsync({
        sub: user.id,
        role: user.role,
        tokenVersion: user.tokenVersion,
      }),
    };
  }

  async register(input: RegisterInput): Promise<AuthResponse> {
    const email = input.email.toLowerCase();
    if (await this.users.findByEmail(email))
      throw new AppException(HttpStatus.CONFLICT, 'EMAIL_TAKEN', 'Email đã được đăng ký');
    try {
      const user = await this.users.create({ ...input, email }, await hash(input.password, 10));
      return this.response(user);
    } catch (error) {
      if (isPrismaUniqueError(error))
        throw new AppException(HttpStatus.CONFLICT, 'EMAIL_TAKEN', 'Email đã được đăng ký');
      throw error;
    }
  }

  async login(input: LoginInput): Promise<AuthResponse> {
    const user = await this.users.findByEmail(input.email);
    const passwordMatches = await compare(
      input.password,
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );
    if (!user || !passwordMatches) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Email hoặc mật khẩu không đúng',
      );
    }
    if (user.status === 'LOCKED') {
      throw new AppException(HttpStatus.FORBIDDEN, 'ACCOUNT_LOCKED', 'Tài khoản đã bị khóa');
    }
    return this.response(user);
  }

  async logout(userId: string): Promise<{ loggedOut: true }> {
    await this.users.incrementTokenVersion(userId);
    return { loggedOut: true };
  }

  async forgotPassword(input: ForgotPasswordInput): Promise<{ sent: true }> {
    const user = await this.users.findByEmail(input.email.toLowerCase());
    if (user && user.status === 'ACTIVE') {
      const token = randomBytes(32).toString('hex');
      const tokenHash = sha256Hex(token);
      const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);
      await this.users.setPasswordResetToken(user.id, tokenHash, expiresAt);
      this.events.emit(AppEvents.PasswordResetRequested, {
        email: user.email,
        fullName: user.fullName,
        token,
      });
    }
    return { sent: true };
  }

  async resetPassword(input: ResetPasswordInput): Promise<{ reset: true }> {
    const invalidError = () =>
      new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn',
      );
    const user = await this.users.findByEmail(input.email.toLowerCase());
    const now = new Date();
    const tokenHash = sha256Hex(input.token);
    if (
      !user ||
      user.status !== 'ACTIVE' ||
      !user.passwordResetTokenHash ||
      !user.passwordResetExpiresAt ||
      user.passwordResetExpiresAt.getTime() <= now.getTime() ||
      !safeEqualHex(user.passwordResetTokenHash, tokenHash)
    ) {
      throw invalidError();
    }
    const passwordHash = await hash(input.newPassword, 10);
    const updated = await this.users.consumePasswordReset(user.id, tokenHash, now, passwordHash);
    if (updated === 0) {
      throw invalidError();
    }
    return { reset: true };
  }

  async me(id: string): Promise<UserDto> {
    const user = await this.users.findById(id);
    if (!user)
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Không tìm thấy tài khoản');
    return this.users.toUserDto(user);
  }
}
