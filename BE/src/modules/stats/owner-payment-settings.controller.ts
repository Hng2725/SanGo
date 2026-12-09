import { Controller, Get, Header, Put, UseInterceptors } from '@nestjs/common';
import { NoFilesInterceptor } from '@nestjs/platform-express';
import {
  ownerPaymentSettingsSchema,
  type AuthUser,
  type OwnerPaymentSettingsInput,
} from '@sango/shared';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { ZodBody } from '../../common/decorators/zod.decorators';
import { OwnerPaymentSettingsService } from './owner-payment-settings.service';

@Roles('OWNER')
@Controller('owner/stats/payment-settings')
export class OwnerPaymentSettingsController {
  constructor(private readonly settings: OwnerPaymentSettingsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  get(@CurrentUser() user: AuthUser) {
    return this.settings.get(user.id);
  }

  @Put()
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(NoFilesInterceptor({ limits: { fields: 2, fieldSize: 1024 } }))
  save(
    @CurrentUser() user: AuthUser,
    @ZodBody(ownerPaymentSettingsSchema) input: OwnerPaymentSettingsInput,
  ) {
    return this.settings.save(user.id, input);
  }
}
