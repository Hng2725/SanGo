import { Controller, Delete, Get, Header, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  checkoutContactSchema,
  createHoldSchema,
  idSchema,
  type AuthUser,
  type CheckoutContactInput,
  type CreateHoldInput,
} from '@sango/shared';
import { Roles, CurrentUser } from '../../common/decorators/auth.decorators';
import { ZodBody, ZodParam } from '../../common/decorators/zod.decorators';
import { RateLimit } from '../../common/guards/rate-limit.guard';
import { HoldsService } from './holds.service';

@Controller('holds')
export class HoldsController {
  constructor(private readonly holdsService: HoldsService) {}

  @Post()
  @Roles('CUSTOMER')
  @RateLimit(20, 60)
  @HttpCode(HttpStatus.CREATED)
  async create(@CurrentUser() user: AuthUser, @ZodBody(createHoldSchema) input: CreateHoldInput) {
    return this.holdsService.createHold(user.id, input);
  }

  @Get(':id/payment')
  @Roles('CUSTOMER')
  @Header('Cache-Control', 'no-store')
  getPayment(@CurrentUser() user: AuthUser, @ZodParam('id', idSchema) id: string) {
    return this.holdsService.getPayment(id, user.id);
  }

  @Post(':id/payment')
  @Roles('CUSTOMER')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  beginPayment(
    @CurrentUser() user: AuthUser,
    @ZodParam('id', idSchema) id: string,
    @ZodBody(checkoutContactSchema) contact: CheckoutContactInput,
  ) {
    return this.holdsService.getPayment(id, user.id, contact);
  }

  @Delete(':id')
  @Roles('CUSTOMER')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.holdsService.deleteHold(id, user.id);
  }
}
