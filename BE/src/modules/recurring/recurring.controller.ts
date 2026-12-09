import { Controller, Get, Header, HttpCode, HttpStatus, Patch, Post } from '@nestjs/common';
import {
  createRecurringSchema,
  idSchema,
  recurringHoldIdsSchema,
  recurringHoldSchema,
  recurringCheckoutSchema,
  recurringPreviewSchema,
  type AuthUser,
  type CreateRecurringInput,
  type RecurringPaymentInput,
  type RecurringHoldInput,
  type RecurringPreviewInput,
} from '@sango/shared';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { ZodBody, ZodParam } from '../../common/decorators/zod.decorators';
import { RecurringService } from './recurring.service';

@Controller()
export class RecurringController {
  constructor(private readonly recurringService: RecurringService) {}

  @Post('recurring/preview')
  @Roles('CUSTOMER')
  @HttpCode(HttpStatus.OK)
  preview(
    @CurrentUser() user: AuthUser,
    @ZodBody(recurringPreviewSchema) body: RecurringPreviewInput,
  ) {
    return this.recurringService.preview(user.id, body);
  }

  @Post('recurring/payment')
  @Roles('CUSTOMER')
  @Header('Cache-Control', 'no-store')
  @HttpCode(HttpStatus.OK)
  payment(
    @CurrentUser() user: AuthUser,
    @ZodBody(recurringCheckoutSchema) body: RecurringPaymentInput,
  ) {
    return this.recurringService.payment(user.id, body);
  }

  @Post('recurring/hold')
  @Roles('CUSTOMER')
  @Header('Cache-Control', 'no-store')
  hold(@CurrentUser() user: AuthUser, @ZodBody(recurringHoldSchema) body: RecurringHoldInput) {
    return this.recurringService.holdPayment(user.id, body);
  }

  @Post('recurring/hold/release')
  @Roles('CUSTOMER')
  @HttpCode(HttpStatus.NO_CONTENT)
  release(@CurrentUser() user: AuthUser, @ZodBody(recurringHoldIdsSchema) holdIds: string[]) {
    return this.recurringService.releaseHolds(user.id, holdIds);
  }

  @Post('recurring')
  @Roles('CUSTOMER')
  @HttpCode(HttpStatus.CREATED)
  create(
    @CurrentUser() user: AuthUser,
    @ZodBody(createRecurringSchema) body: CreateRecurringInput,
  ) {
    return this.recurringService.create(user.id, body);
  }

  @Get('me/recurring')
  @Roles('CUSTOMER')
  listMine(@CurrentUser() user: AuthUser) {
    return this.recurringService.listMine(user.id);
  }

  @Patch('me/recurring/:id/cancel')
  @Roles('CUSTOMER')
  cancelSeries(@ZodParam('id', idSchema) id: string, @CurrentUser() user: AuthUser) {
    return this.recurringService.cancelSeries(id, user);
  }

  @Patch('owner/recurring/:id/confirm')
  @Roles('OWNER')
  confirmSeries(@ZodParam('id', idSchema) id: string, @CurrentUser() user: AuthUser) {
    return this.recurringService.confirmSeries(id, user);
  }
}
