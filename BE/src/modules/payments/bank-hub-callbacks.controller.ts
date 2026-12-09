import { Body, Controller, Headers, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { bankHubEventSchema, bankHubIpnSchema } from '@sango/shared';
import { Public } from '../../common/decorators/auth.decorators';
import { AppException } from '../../common/exceptions/app.exception';
import { RateLimit } from '../../common/guards/rate-limit.guard';
import { RawResponse } from '../../common/interceptors/transform.interceptor';
import { BankHubService } from '../bank-hub/bank-hub.service';
import { PaymentFinalizationService } from './payment-finalization.service';
import { PaymentsService } from './payments.service';

@Public()
@Controller('payments/bank-hub')
export class BankHubCallbacksController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly finalization: PaymentFinalizationService,
    private readonly bankHub: BankHubService,
  ) {}

  @Post('ipn')
  @RateLimit(60, 60)
  @RawResponse()
  @HttpCode(HttpStatus.OK)
  async receiveIpn(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
  ) {
    this.payments.assertBankHubIpn(authorization);
    const parsed = bankHubIpnSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Dữ liệu giao dịch Bank Hub không hợp lệ',
      );
    }
    const code = await this.payments.reconcileBankHub(parsed.data, new Date());
    if (code) await this.finalization.finalize(code);
    return { success: true };
  }

  @Post('events')
  @RateLimit(60, 60)
  @RawResponse()
  @HttpCode(HttpStatus.OK)
  async receiveEvent(@Headers('x-secret-key') secret: string | undefined, @Body() body: unknown) {
    this.payments.assertBankHubEventSecret(secret);
    const parsed = bankHubEventSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Dữ liệu sự kiện Bank Hub không hợp lệ',
      );
    }
    await this.bankHub.handleEvent(
      secret,
      parsed.data.event,
      parsed.data.metadata.bank_account_xid,
    );
    return { success: true };
  }
}
