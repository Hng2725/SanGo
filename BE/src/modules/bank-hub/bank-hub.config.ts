import { createHash, timingSafeEqual } from 'node:crypto';
import { HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { BankHubMode } from '@sango/shared';
import { AppException } from '../../common/exceptions/app.exception';
import type { Env } from '../../config/env';

export function bankHubMode(config: ConfigService<Env>): BankHubMode | undefined {
  if (
    config.get('SEPAY_BANK_HUB_CLIENT_ID') &&
    config.get('SEPAY_BANK_HUB_CLIENT_SECRET') &&
    config.get('SEPAY_BANK_HUB_IPN_KEY') &&
    config.get('SEPAY_BANK_HUB_EVENT_SECRET')
  ) {
    return config.get<BankHubMode>('SEPAY_BANK_HUB_MODE');
  }
}

export function assertBankHubSecret(expected?: string, supplied?: string) {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  if (!expected || !supplied || !timingSafeEqual(digest(expected), digest(supplied))) {
    throw new AppException(
      HttpStatus.UNAUTHORIZED,
      'UNAUTHORIZED',
      'Xác thực SePay Bank Hub thất bại',
    );
  }
}
