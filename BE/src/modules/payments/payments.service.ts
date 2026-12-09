import { createHash, randomBytes } from 'node:crypto';
import { HttpStatus, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma, type PaymentTxStatus } from '@prisma/client';
import type {
  BankHubIpnInput,
  BankHubMode,
  CheckoutRequest,
  OwnerPaymentSettingsDto,
  PaymentReviewItemDto,
  ResolvePaymentReviewInput,
  SePayTransferInput,
  VietQrPaymentDto,
} from '@sango/shared';
import { AppEvents, type PaymentReviewEventPayload } from '../../common/events/app-events';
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
import {
  formatTransferContent,
  paymentReviewInclude,
  toPaymentReviewItemDto,
  toPaymentStatus,
} from './payment.mapper';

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

const REVIEW_PAYMENT_CONDITION: Prisma.BookingPaymentWhereInput = {
  OR: [
    { completionFailedAt: { not: null } },
    { paidAt: null, transactions: { some: { status: { not: 'MATCHED' } } } },
    { transactions: { some: { status: 'DUPLICATE' } } },
    { paidAt: null, transactionId: { not: null } },
  ],
};

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env>,
    @Optional() private readonly eventEmitter?: EventEmitter2,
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

  async keepsHold(
    tx: Prisma.TransactionClient,
    holdId: string,
    customerId?: string,
    now: Date = new Date(),
  ) {
    return Boolean(
      await tx.bookingPayment.findFirst({
        where: {
          ...(customerId ? { customerId } : {}),
          verificationEnabled: true,
          checkoutRequest: { not: Prisma.DbNull },
          submittedAt: null,
          expiresAt: { gt: now },
          OR: [
            { quoteKey: `hold:${holdId}` },
            { quoteKey: { contains: holdId } },
            {
              checkoutRequest: {
                path: ['input', 'holdIds'],
                array_contains: [holdId],
              },
            },
          ],
        },
        select: { code: true },
      }),
    );
  }

  async isPaid(tx: Prisma.TransactionClient, code: string, customerId?: string): Promise<boolean> {
    const payment = await tx.bookingPayment.findFirst({
      where: {
        code,
        ...(customerId ? { customerId } : {}),
        verificationEnabled: true,
        paidAt: { not: null },
      },
      select: { code: true },
    });
    return Boolean(payment);
  }

  async findExistingQuote(
    customerId: string,
    quoteKey: string,
    amount: number,
    transfer: OwnerPaymentSettingsDto | null,
    now: Date = new Date(),
  ): Promise<VietQrPaymentDto | undefined> {
    if (!transfer || amount <= 0) return undefined;
    const bankBin = vietQrBankBin(transfer.bankName);
    if (!bankBin) return undefined;
    const record = await this.prisma.bookingPayment.findFirst({
      where: {
        customerId,
        quoteKey,
        accountNumber: transfer.accountNumber,
        bankBin,
        amount,
        submittedAt: null,
        expiresAt: { gt: now },
        completionFailedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!record) return undefined;
    const transferContent = formatTransferContent(record.code, bankBin);
    return {
      ...toPaymentStatus(record, now),
      automatic: record.verificationEnabled,
      payload: buildVietQr(bankBin, transfer.accountNumber, amount, transferContent),
      transferContent,
      sandbox: record.bankHubMode === 'sandbox' || undefined,
    };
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
      where: {
        ...details,
        expiresAt: { gt: now },
        submittedAt: null,
        transactionId: null,
        completionFailedAt: null,
        transactions: { none: {} },
      },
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
    const transferContent = formatTransferContent(record.code, bankBin);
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
    expected?: {
      ownerId?: string;
      courtId?: string;
      startAt?: string;
      endAt?: string;
    },
  ): Promise<{ verifiedPaid: boolean }> {
    const result = await tx.bookingPayment.updateMany({
      where: {
        code,
        customerId,
        quoteKey,
        amount,
        submittedAt: null,
        completionFailedAt: null,
        OR: [
          ...(!requireVerification ? [{ verificationEnabled: false, expiresAt: { gt: now } }] : []),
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
    const claimed = await tx.bookingPayment.findUnique({
      where: { code },
      select: {
        verificationEnabled: true,
        paidAt: true,
        accountNumber: true,
        bankBin: true,
        bankHubMode: true,
        bankHubAccountXid: true,
        checkoutRequest: true,
      },
    });
    if (claimed && expected) {
      if (
        expected.courtId &&
        claimed.checkoutRequest &&
        typeof claimed.checkoutRequest === 'object'
      ) {
        const req = claimed.checkoutRequest as {
          kind?: unknown;
          input?: { courtId?: unknown; startAt?: unknown; endAt?: unknown };
        };
        if (
          req.kind === 'booking' &&
          req.input &&
          typeof req.input.courtId === 'string' &&
          typeof req.input.startAt === 'string' &&
          typeof req.input.endAt === 'string'
        ) {
          const sameCourt = req.input.courtId === expected.courtId;
          const sameStart =
            !expected.startAt ||
            new Date(req.input.startAt).getTime() === new Date(expected.startAt).getTime();
          const sameEnd =
            !expected.endAt ||
            new Date(req.input.endAt).getTime() === new Date(expected.endAt).getTime();
          if (!sameCourt || !sameStart || !sameEnd) {
            throw new AppException(
              HttpStatus.CONFLICT,
              'CONFLICT',
              'Mã chuyển khoản không khớp với sân hoặc khung giờ đã chọn',
            );
          }
        }
      }
      if (expected.ownerId && claimed.accountNumber && claimed.bankBin) {
        const [ownerSettings, ownerBankHub] = await Promise.all([
          tx.ownerPaymentSettings.findUnique({
            where: { ownerId: expected.ownerId },
            select: { accountNumber: true, bankName: true },
          }),
          claimed.bankHubAccountXid
            ? tx.bankHubConnection.findFirst({
                where: {
                  ownerId: expected.ownerId,
                  accountXid: claimed.bankHubAccountXid,
                },
                select: { accountXid: true },
              })
            : Promise.resolve(null),
        ]);
        const settingsMatch =
          Boolean(ownerSettings) &&
          ownerSettings?.accountNumber === claimed.accountNumber &&
          vietQrBankBin(ownerSettings.bankName) === claimed.bankBin;
        if (!settingsMatch && !ownerBankHub) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'CONFLICT',
            'Mã chuyển khoản không thuộc chủ sân của sân đã chọn',
          );
        }
      }
    }
    return {
      verifiedPaid: Boolean(claimed?.verificationEnabled && claimed?.paidAt),
    };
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

  async listMyPayments(customerId: string): Promise<PaymentReviewItemDto[]> {
    const now = new Date();
    const records = await this.prisma.bookingPayment.findMany({
      where: {
        customerId,
        OR: [
          { submittedAt: null, verificationEnabled: true },
          { completionFailedAt: { not: null } },
          { failureReason: { not: null } },
          { transactions: { some: { status: { not: 'MATCHED' } } } },
        ],
      },
      include: paymentReviewInclude,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return records.map((record) => toPaymentReviewItemDto(record, now));
  }

  private async getOwnerOwnershipConditions(
    ownerId: string,
  ): Promise<Prisma.BookingPaymentWhereInput[]> {
    const [settings, connections] = await Promise.all([
      this.prisma.ownerPaymentSettings.findUnique({
        where: { ownerId },
        select: { accountNumber: true, bankName: true },
      }),
      this.prisma.bankHubConnection.findMany({
        where: { ownerId },
        select: { mode: true, accountXid: true, accountNumber: true, bankBin: true },
      }),
    ]);

    const matches: Prisma.BookingPaymentWhereInput[] = [
      { bookings: { some: { court: { venue: { ownerId } } } } },
    ];
    const notOtherOwnerBooking: Prisma.BookingPaymentWhereInput = {
      NOT: { bookings: { some: { court: { venue: { ownerId: { not: ownerId } } } } } },
    };
    if (settings) {
      const bankBin = vietQrBankBin(settings.bankName);
      if (bankBin) {
        matches.push({
          AND: [{ accountNumber: settings.accountNumber, bankBin }, notOtherOwnerBooking],
        });
      }
    }
    for (const conn of connections) {
      if (conn.accountXid) {
        matches.push({
          AND: [
            { bankHubMode: conn.mode, bankHubAccountXid: conn.accountXid },
            notOtherOwnerBooking,
          ],
        });
      }
      if (conn.accountNumber && conn.bankBin) {
        matches.push({
          AND: [{ accountNumber: conn.accountNumber, bankBin: conn.bankBin }, notOtherOwnerBooking],
        });
      }
    }
    return matches;
  }

  async listOwnerReview(ownerId: string): Promise<PaymentReviewItemDto[]> {
    const ownerMatches = await this.getOwnerOwnershipConditions(ownerId);
    if (ownerMatches.length === 0) return [];
    const now = new Date();
    const records = await this.prisma.bookingPayment.findMany({
      where: {
        AND: [{ OR: ownerMatches }, REVIEW_PAYMENT_CONDITION],
      },
      include: paymentReviewInclude,
      orderBy: [{ resolvedAt: 'asc' }, { createdAt: 'desc' }],
      take: 100,
    });
    return records.map((record) => toPaymentReviewItemDto(record, now));
  }

  async resolveOwnerReview(
    ownerId: string,
    code: string,
    input: ResolvePaymentReviewInput,
  ): Promise<PaymentReviewItemDto> {
    const existing = await this.prisma.bookingPayment.findUnique({
      where: { code },
      select: {
        code: true,
        resolvedAt: true,
        accountNumber: true,
        bankBin: true,
        bankHubMode: true,
        bankHubAccountXid: true,
      },
    });
    if (!existing) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Không tìm thấy giao dịch');
    }

    const ownerMatches = await this.getOwnerOwnershipConditions(ownerId);
    const belongsToOwner =
      ownerMatches.length > 0 &&
      Boolean(
        await this.prisma.bookingPayment.findFirst({
          where: { code, OR: ownerMatches },
          select: { code: true },
        }),
      );
    if (!belongsToOwner) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Bạn không có quyền xử lý giao dịch này',
      );
    }

    const reviewable = await this.prisma.bookingPayment.findFirst({
      where: { code, resolvedAt: null, AND: [REVIEW_PAYMENT_CONDITION] },
      select: { code: true },
    });
    if (!reviewable) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'CONFLICT',
        'Giao dịch này đã được xử lý hoặc không thuộc diện cần đối soát',
      );
    }

    const now = new Date();
    const updated = await this.prisma.bookingPayment.update({
      where: { code },
      data: {
        resolvedAt: now,
        resolvedById: ownerId,
        resolutionNote: input.resolutionNote,
      },
      include: paymentReviewInclude,
    });
    return toPaymentReviewItemDto(updated, now);
  }

  async listAdminReview(): Promise<PaymentReviewItemDto[]> {
    const now = new Date();
    const records = await this.prisma.bookingPayment.findMany({
      where: REVIEW_PAYMENT_CONDITION,
      include: paymentReviewInclude,
      orderBy: [{ resolvedAt: 'asc' }, { createdAt: 'desc' }],
      take: 100,
    });
    return records.map((record) => toPaymentReviewItemDto(record, now));
  }

  async resolveAdminReview(
    adminId: string,
    code: string,
    input: ResolvePaymentReviewInput,
  ): Promise<PaymentReviewItemDto> {
    const existing = await this.prisma.bookingPayment.findUnique({
      where: { code },
      select: { code: true, resolvedAt: true },
    });
    if (!existing) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Không tìm thấy giao dịch');
    }
    const reviewable = await this.prisma.bookingPayment.findFirst({
      where: { code, resolvedAt: null, AND: [REVIEW_PAYMENT_CONDITION] },
      select: { code: true },
    });
    if (!reviewable) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'CONFLICT',
        'Giao dịch này đã được xử lý hoặc không thuộc diện cần đối soát',
      );
    }
    const now = new Date();
    const updated = await this.prisma.bookingPayment.update({
      where: { code },
      data: {
        resolvedAt: now,
        resolvedById: adminId,
        resolutionNote: input.resolutionNote,
      },
      include: paymentReviewInclude,
    });
    return toPaymentReviewItemDto(updated, now);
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

  assertBankHubEventSecret(secret?: string) {
    const expected =
      bankHubMode(this.config) && this.config.get<string>('SEPAY_BANK_HUB_EVENT_SECRET');
    assertBankHubSecret(expected, secret);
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

  private emitNeedsReview(paymentCode: string, reason: string) {
    this.eventEmitter?.emit(AppEvents.PaymentNeedsReview, {
      paymentCode,
      reason,
    } satisfies PaymentReviewEventPayload);
  }

  private async recordTransaction(
    paymentCode: string,
    transfer: IncomingTransfer,
    transferAt: Date,
    status: PaymentTxStatus,
  ): Promise<'created' | 'duplicate'> {
    try {
      await this.prisma.paymentTransaction.create({
        data: {
          paymentCode,
          providerTransactionId: transfer.id,
          amount: transfer.amount,
          transferAt,
          rawContent: transfer.content,
          status,
        },
      });
      return 'created';
    } catch (error) {
      if (isPrismaUniqueError(error)) {
        return 'duplicate';
      }
      throw error;
    }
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

    // Idempotent replay of the exact same provider transaction already applied to this payment.
    if (payment.transactionId === transfer.id) {
      return payment.paidAt ? code : undefined;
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

    // Already paid by an earlier transaction -> record this 2nd transfer as DUPLICATE for review.
    if (payment.paidAt) {
      const recorded = await this.recordTransaction(code, transfer, transferAt, 'DUPLICATE');
      if (recorded === 'duplicate') return undefined;
      const reason =
        'Nhận thêm giao dịch chuyển khoản trùng cho mã đã thanh toán. Cần đối soát hoàn tiền.';
      await this.prisma.bookingPayment.updateMany({
        where: { code },
        data: { failureReason: reason },
      });
      this.emitNeedsReview(code, reason);
      return undefined;
    }

    const withinWindow =
      +transferAt >= Math.floor(+payment.createdAt / 1_000) * 1_000 &&
      transferAt <= payment.expiresAt &&
      +transferAt <= +now + 60_000;

    // Follow-up transfer when payment.transactionId is already set (e.g., customer topped up an UNDERPAID transfer).
    if (payment.transactionId) {
      if (!withinWindow) {
        const recorded = await this.recordTransaction(code, transfer, transferAt, 'LATE');
        if (recorded === 'duplicate') return undefined;
        const reason = 'Giao dịch chuyển khoản bổ sung đến ngoài thời hạn giữ chỗ. Cần đối soát.';
        await this.prisma.bookingPayment.updateMany({
          where: { code, paidAt: null },
          data: {
            receivedAmount: (payment.receivedAmount ?? 0) + transfer.amount,
            failureReason: reason,
          },
        });
        this.emitNeedsReview(code, reason);
        return undefined;
      }

      const priorTxs =
        (await this.prisma.paymentTransaction.findMany({
          where: { paymentCode: code },
          select: { amount: true, status: true },
        })) ?? [];
      const hasOnlyUnderpaidPrior =
        priorTxs.length > 0 && priorTxs.every((tx) => tx.status === 'UNDERPAID');
      const priorSum =
        priorTxs.length > 0
          ? priorTxs.reduce((sum, tx) => sum + tx.amount, 0)
          : (payment.receivedAmount ?? 0);
      const totalReceived = priorSum + transfer.amount;

      if (hasOnlyUnderpaidPrior && totalReceived === payment.amount) {
        const recorded = await this.recordTransaction(code, transfer, transferAt, 'MATCHED');
        if (recorded === 'duplicate') {
          const current = await this.prisma.bookingPayment.findUnique({ where: { code } });
          return current?.paidAt ? code : undefined;
        }
        const updated = await this.prisma.bookingPayment.updateMany({
          where: { code, paidAt: null },
          data: {
            transferAt,
            receivedAmount: totalReceived,
            paidAt: transferAt,
            failureReason: null,
          },
        });
        return updated.count === 1 ? code : undefined;
      }

      const txStatus: PaymentTxStatus = totalReceived < payment.amount ? 'UNDERPAID' : 'OVERPAID';
      const recorded = await this.recordTransaction(code, transfer, transferAt, txStatus);
      if (recorded === 'duplicate') return undefined;
      const reason =
        txStatus === 'UNDERPAID'
          ? `Chuyển thiếu tiền: tổng nhận ${totalReceived.toLocaleString('vi-VN')}đ / cần ${payment.amount.toLocaleString('vi-VN')}đ.`
          : `Chuyển thừa tiền: tổng nhận ${totalReceived.toLocaleString('vi-VN')}đ / cần ${payment.amount.toLocaleString('vi-VN')}đ.`;
      await this.prisma.bookingPayment.updateMany({
        where: { code, paidAt: null },
        data: {
          receivedAmount: totalReceived,
          failureReason: reason,
        },
      });
      this.emitNeedsReview(code, reason);
      return undefined;
    }

    // First incoming transfer for this payment code.
    let txStatus: PaymentTxStatus;
    let failureReason: string | null = null;
    if (!withinWindow) {
      txStatus = 'LATE';
      failureReason =
        'Giao dịch chuyển khoản đến ngoài thời hạn giữ chỗ. Cần kiểm tra và đối soát.';
    } else if (transfer.amount === payment.amount) {
      txStatus = 'MATCHED';
    } else if (transfer.amount < payment.amount) {
      txStatus = 'UNDERPAID';
      failureReason = `Chuyển thiếu tiền: nhận ${transfer.amount.toLocaleString('vi-VN')}đ / cần ${payment.amount.toLocaleString('vi-VN')}đ.`;
    } else {
      txStatus = 'OVERPAID';
      failureReason = `Chuyển thừa tiền: nhận ${transfer.amount.toLocaleString('vi-VN')}đ / cần ${payment.amount.toLocaleString('vi-VN')}đ.`;
    }

    const paidAt = txStatus === 'MATCHED' ? transferAt : null;
    const recorded = await this.recordTransaction(code, transfer, transferAt, txStatus);
    if (recorded === 'duplicate') {
      const current = await this.prisma.bookingPayment.findUnique({ where: { code } });
      return current?.paidAt && current.transactionId === transfer.id ? code : undefined;
    }

    try {
      const updated = await this.prisma.bookingPayment.updateMany({
        where: { code, transactionId: null },
        data: {
          transactionId: transfer.id,
          transferAt,
          receivedAmount: transfer.amount,
          paidAt,
          ...(failureReason !== null ? { failureReason } : {}),
        },
      });
      if (!paidAt) {
        if (failureReason) this.emitNeedsReview(code, failureReason);
        return undefined;
      }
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
