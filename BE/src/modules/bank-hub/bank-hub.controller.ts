import { Controller, Get, Header, HttpCode, Post } from '@nestjs/common';
import type { AuthUser } from '@sango/shared';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { BankHubService } from './bank-hub.service';

@Roles('OWNER')
@Controller('owner/stats/bank-hub')
export class BankHubController {
  constructor(private readonly bankHub: BankHubService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  status(@CurrentUser() user: AuthUser) {
    return this.bankHub.getStatus(user.id);
  }

  @Post('link')
  @Header('Cache-Control', 'no-store')
  link(@CurrentUser() user: AuthUser) {
    return this.bankHub.link(user.id);
  }

  @Post('unlink')
  @Header('Cache-Control', 'no-store')
  unlink(@CurrentUser() user: AuthUser) {
    return this.bankHub.unlink(user.id);
  }

  @Post('refresh')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  refresh(@CurrentUser() user: AuthUser) {
    return this.bankHub.refresh(user.id);
  }
}
