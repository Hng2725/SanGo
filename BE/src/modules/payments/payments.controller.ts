import {
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  type RawBodyRequest,
} from '@nestjs/common';
import type { Request } from 'express';
import { paymentCodeSchema, sePayTransferSchema, type AuthUser } from '@sango/shared';
import { CurrentUser, Public, Roles } from '../../common/decorators/auth.decorators';
import { ZodParam } from '../../common/decorators/zod.decorators';
import { AppException } from '../../common/exceptions/app.exception';
import { RawResponse } from '../../common/interceptors/transform.interceptor';
import { PaymentsService } from './payments.service';
import { PaymentFinalizationService } from './payment-finalization.service';

@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly finalization: PaymentFinalizationService,
  ) {}

  @Get(':code')
  @Roles('CUSTOMER')
  @Header('Cache-Control', 'no-store')
  getStatus(@CurrentUser() user: AuthUser, @ZodParam('code', paymentCodeSchema) code: string) {
    return this.payments.getStatus(code, user.id);
  }

  @Post('sepay/webhook')
  @Public()
  @RawResponse()
  @HttpCode(HttpStatus.OK)
  async receiveSePay(
    @Headers('x-sepay-timestamp') timestamp: string | undefined,
    @Headers('x-sepay-signature') signature: string | undefined,
    @Req() request: RawBodyRequest<Request>,
  ) {
    this.payments.assertWebhookSignature(timestamp, signature, request.rawBody);
    const parsed = sePayTransferSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Dữ liệu giao dịch SePay không hợp lệ',
      );
    }
    const code = await this.payments.reconcile(parsed.data, new Date());
    if (code) await this.finalization.finalize(code);
    return { success: true };
  }
}
