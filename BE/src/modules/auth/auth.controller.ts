import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import type {
  AuthUser,
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
} from '@sango/shared';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from '@sango/shared';
import { CurrentUser, Public } from '../../common/decorators/auth.decorators';
import { ZodBody } from '../../common/decorators/zod.decorators';
import { RateLimit } from '../../common/guards/rate-limit.guard';
import { AuthService } from './auth.service';
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}
  @Post('register')
  @Public()
  @RateLimit(10, 60)
  register(@ZodBody(registerSchema) input: RegisterInput) {
    return this.auth.register(input);
  }
  @Post('login')
  @Public()
  @HttpCode(200)
  @RateLimit(15, 60)
  login(@ZodBody(loginSchema) input: LoginInput) {
    return this.auth.login(input);
  }
  @Post('logout')
  @HttpCode(200)
  logout(@CurrentUser() user: AuthUser) {
    return this.auth.logout(user.id);
  }
  @Post('forgot-password')
  @Public()
  @HttpCode(200)
  @RateLimit(5, 60)
  forgotPassword(@ZodBody(forgotPasswordSchema) input: ForgotPasswordInput) {
    return this.auth.forgotPassword(input);
  }
  @Post('reset-password')
  @Public()
  @HttpCode(200)
  @RateLimit(5, 60)
  resetPassword(@ZodBody(resetPasswordSchema) input: ResetPasswordInput) {
    return this.auth.resetPassword(input);
  }
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }
}
