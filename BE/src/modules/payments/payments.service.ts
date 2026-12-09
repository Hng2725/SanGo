import { createHash, randomBytes } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import type {
  BankHubIpnInput,
  BankHubMode,
  CheckoutRequest,
  OwnerPaymentSettingsDto,
  SePayTransferInput,
} from '@sango/shared';
import { AppException } from '../../common/exceptions/app.exception';
import { isPrismaUniqueError } from '../../common/utils/prisma-errors';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { assertBankHubSecret, bankHubMode } from '../bank-hub/bank-hub.config';
import {
  buildVietQr,
  hasValidSePaySignature,
  paymentReferenceIn,
  vietQrBankBin,
} from './payment-protocol';
import { toPaymentStatus } from './payment.mapper';

export function recurringPaymentKey(
  courtId: string,
  items: readonly { startAt: string; endAt: string }[],
) {
  return createHash('sha256')
    .update(JSON.stringify([courtId, items.map(({ startAt, endAt }) => [startAt, endAt])]))
    .digest('hex');
}

interface PaymentQuote {
  customerId: string;
  ownerId: string;
  quoteKey: string;
  amount: number;
  expiresAt: Date;
  transfer: OwnerPaymentSettingsDto | null;
  checkoutRequest?: CheckoutRequest;
}

interface BankHubBinding {
  bankHubMode: BankHubMode;
  bankHubAccountXid: string;
}

interface IncomingTransfer {
  id: string;
  content: string;
  accountNumber: string;
  amount: number;
  transferAt: string;
  bankBin?: string;
  binding?: BankHubBinding;
}

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env>,
  ) {}

  private isVerificationEnabled(ownerId: string, accountNumber: string, bankBin?: string) {
    return Boolean(
      this.config.get('SEPAY_WEBHOOK_SECRET') &&
      bankBin &&
      ownerId === this.config.get('SEPAY_OWNER_ID') &&
      accountNumber === this.config.get('SEPAY_ACCOUNT_NUMBER') &&
      bankBin === this.config.get('SEPAY_BANK_BIN'),
    );
  }

  async requiresVerification(tx: Prisma.TransactionClient, ownerId: string, amount: number) {
    if (
      amount <= 0 ||
      (!bankHubMode(this.config) &&
        (!this.config.get('SEPAY_WEBHOOK_SECRET') || ownerId !== this.config.get('SEPAY_OWNER_ID')))
    )
      return false;
    const account = await tx.ownerPaymentSettings.findUnique({
      where: { ownerId },
      select: { accountNumber: true, bankName: true },
    });
    const bankBin = account && vietQrBankBin(account.bankName);
    if (!account || !bankBin) return false;
    return (
      this.isVerificationEnabled(ownerId, account.accountNumber, bankBin) ||
      Boolean(await this.bankHubBinding(tx, ownerId, account.accountNumber, bankBin))
    );
  }

  private async bankHubBinding(
    tx: Prisma.TransactionClient,
    ownerId: string,
    accountNumber: string,
    bankBin: string,
  ): Promise<BankHubBinding | undefined> {
    const mode = bankHubMode(this.config);
    if (!mode) return;
    const connection = await tx.bankHubConnection.findFirst({
      where: { ownerId, mode, accountNumber, bankBin, active: true },
      select: { accountXid: true },
    });
    if (connection?.accountXid)
      return { bankHubMode: mode, bankHubAccountXid: connection.accountXid };
  }

  async keepsHold(tx: Prisma.TransactionClient, holdId: string, customerId: string) {
    return Boolean(
      await tx.bookingPayment.findFirst({
        where: {
          quoteKey: `hold:${holdId}`,
          customerId,
          verificationEnabled: true,
          checkoutRequest: { not: Prisma.DbNull },
          submittedAt: null,
          expiresAt: { gt: new Date() },
        },
        select: { code: true },
      }),
    );
  }

  // Call under the customer row lock to reuse the same code across checkout retries.
  async quote(tx: Prisma.TransactionClient, input: PaymentQuote) {
    const { transfer, customerId, ownerId, quoteKey, amount, expiresAt } = input;
    if (!transfer || amount <= 0) return undefined;
    const { accountNumber } = transfer;
    const bankBin = vietQrBankBin(transfer.bankName);
    if (!bankBin) return undefined;
    const now = new Date();
    if (expiresAt <= now) return undefined;
    const binding = await this.bankHubBinding(tx, ownerId, accountNumber, bankBin);
    const verificationEnabled =
      Boolean(binding) || this.isVerificationEnabled(ownerId, accountNumber, bankBin);
    if (verificationEnabled && !input.checkoutRequest) return undefined;
    const checkoutRequest = verificationEnabled ? input.checkoutRequest : undefined;
    const details = {
      customerId,
      quoteKey,
      accountNumber,
      bankBin,
      amount,
      verificationEnabled,
      bankHubMode: binding?.bankHubMode ?? null,
      bankHubAccountXid: binding?.bankHubAccountXid ?? null,
    };
    const previous = await tx.bookingPayment.findFirst({
      where: { ...details, expiresAt: { gt: now }, submittedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    const record =
      previous ??
      (await tx.bookingPayment.create({
        data: {
          ...details,
          expiresAt,
          checkoutRequest,
          code: `SG${randomBytes(8).toString('hex').toUpperCase()}`,
        },
      }));
    if (previous && checkoutRequest) {
      await tx.bookingPayment.updateMany({
        where: { code: previous.code, transactionId: null, submittedAt: null },
        data: { checkoutRequest },
      });
    }
    const transferContent = binding && bankBin === '970415' ? 'SEVQR ' + record.code : record.code;
    return {
      ...toPaymentStatus(record, now),
      automatic: verificationEnabled,
      payload: buildVietQr(bankBin, accountNumber, amount, transferContent),
      transferContent,
      sandbox: binding?.bankHubMode === 'sandbox' || undefined,
    };
  }

  async claim(
    tx: Prisma.TransactionClient,
    code: string,
    customerId: string,
    quoteKey: string,
    amount: number,
    now: Date,
    requireVerification = false,
  ) {
    const result = await tx.bookingPayment.updateMany({
      where: {
        code,
        customerId,
        quoteKey,
        amount,
        submittedAt: null,
        expiresAt: { gt: now },
        completionFailedAt: null,
        OR: [
          ...(!requireVerification ? [{ verificationEnabled: false }] : []),
          {
            verificationEnabled: true,
            paidAt: { not: null },
            checkoutRequest: { not: Prisma.DbNull },
          },
        ],
      },
      data: { submittedAt: now },
    });
    if (result.count !== 1) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'CONFLICT',
        'Mã chuyển khoản đã hết hiệu lực hoặc không khớp với lịch đặt. Nếu đã chuyển tiền, vui lòng liên hệ chủ sân.',
      );
    }
  }

  async getStatus(code: string, customerId: string) {
    const record = await this.prisma.bookingPayment.findFirst({
      where: { code, customerId },
      include: { bookings: { take: 1, select: { id: true, recurringSeriesId: true } } },
    });
    if (!record)
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Không tìm thấy giao dịch');
    const now = new Date();
    const payment = toPaymentStatus(record, now);
    if (payment.status === 'MANUAL' && !record.submittedAt && record.expiresAt <= now) {
      payment.status = 'EXPIRED';
    }
    const firstBooking = record.bookings[0];
    return {
      ...payment,
      bookingId: firstBooking?.id,
      recurringSeriesId: firstBooking?.recurringSeriesId ?? undefined,
    };
  }

  assertWebhookSignature(
    timestamp: string | undefined,
    signature: string | undefined,
    body: Buffer | undefined,
  ) {
    const secret = this.config.get<string>('SEPAY_WEBHOOK_SECRET');
    if (!secret || !hasValidSePaySignature(secret, timestamp, signature, body, new Date())) {
      throw new AppException(HttpStatus.UNAUTHORIZED, 'UNAUTHORIZED', 'Chữ ký SePay không hợp lệ');
    }
  }

  async reconcile(transfer: SePayTransferInput, now: Date) {
    if (
      transfer.transferType !== 'in' ||
      transfer.accountNumber !== this.config.get('SEPAY_ACCOUNT_NUMBER')
    )
      return;
    const bankBin = vietQrBankBin(transfer.gateway);
    if (!bankBin || bankBin !== this.config.get('SEPAY_BANK_BIN')) return;
    return this.reconcileIncoming(
      {
        id: String(transfer.id),
        accountNumber: transfer.accountNumber,
        amount: transfer.transferAmount,
        content: transfer.content,
        transferAt: transfer.transactionDate,
        bankBin,
      },
      now,
    );
  }

  assertBankHubIpn(authorization?: string) {
    const key = bankHubMode(this.config) && this.config.get<string>('SEPAY_BANK_HUB_IPN_KEY');
    assertBankHubSecret(key && 'Apikey ' + key, authorization);
  }

  async reconcileBankHub(transfer: BankHubIpnInput, now: Date) {
    const mode = bankHubMode(this.config);
    if (!mode || transfer.transfer_type !== 'credit') return;
    return this.reconcileIncoming(
      {
        id: `bankhub:${mode}:${transfer.transaction_id}`,
        accountNumber: transfer.account_number,
        amount: transfer.amount,
        content: transfer.content,
        transferAt: transfer.transaction_date,
        binding: { bankHubMode: mode, bankHubAccountXid: transfer.bank_account_xid },
      },
      now,
    );
  }

  private async reconcileIncoming(transfer: IncomingTransfer, now: Date) {
    const code = paymentReferenceIn(transfer.content);
    if (!code) return;
    const payment = await this.prisma.bookingPayment.findUnique({ where: { code } });
    if (
      !payment?.verificationEnabled ||
      payment.accountNumber !== transfer.accountNumber ||
      (transfer.bankBin !== undefined && payment.bankBin !== transfer.bankBin) ||
      payment.bankHubMode !== (transfer.binding?.bankHubMode ?? null) ||
      payment.bankHubAccountXid !== (transfer.binding?.bankHubAccountXid ?? null)
    )
      return;
    if (payment.transactionId) {
      return payment.paidAt && payment.transactionId === transfer.id ? code : undefined;
    }

    // SePay reports transactionDate in Vietnam time with second precision.
    const transferAt = parseTransferDate(transfer.transferAt);
    if (!Number.isFinite(+transferAt)) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Thời gian giao dịch không hợp lệ',
      );
    }
    const withinWindow =
      +transferAt >= Math.floor(+payment.createdAt / 1_000) * 1_000 &&
      transferAt <= payment.expiresAt &&
      +transferAt <= +now + 60_000;
    const paidAt = withinWindow && transfer.amount === payment.amount ? transferAt : null;

    try {
      const updated = await this.prisma.bookingPayment.updateMany({
        where: { code, transactionId: null },
        data: {
          transactionId: transfer.id,
          transferAt,
          receivedAmount: transfer.amount,
          paidAt,
        },
      });
      if (!paidAt) return;
      if (updated.count === 1) return code;
      const current = await this.prisma.bookingPayment.findUnique({ where: { code } });
      return current?.paidAt && current.transactionId === transfer.id ? code : undefined;
    } catch (error) {
      // A unique transaction ID makes concurrent deliveries idempotent.
      if (!isPrismaUniqueError(error)) throw error;
    }
  }
}

function parseTransferDate(value: string) {
  if (/^\d{10}$/.test(value)) return new Date(Number(value) * 1000);
  if (/^\d{13}$/.test(value)) return new Date(Number(value));
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(value)) {
    return new Date(value.replace(' ', 'T') + '+07:00');
  }
  return new Date(/^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? value : NaN);
}
