import { HttpException, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { checkoutRequestSchema } from '@sango/shared';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { bankHubMode } from '../bank-hub/bank-hub.config';
import { BookingsService } from '../bookings/bookings.service';
import { RecurringService } from '../recurring/recurring.service';

@Injectable()
export class PaymentFinalizationService {
  private readonly logger = new Logger(PaymentFinalizationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly recurring: RecurringService,
    private readonly config: ConfigService<Env>,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, { waitForCompletion: true })
  async resumeBankHubOrders() {
    const mode = bankHubMode(this.config);
    if (!mode) return;
    const pending = await this.prisma.bookingPayment.findMany({
      where: {
        bankHubMode: mode,
        paidAt: { not: null },
        submittedAt: null,
        completionFailedAt: null,
      },
      select: { code: true },
      orderBy: { paidAt: 'asc' },
      take: 20,
    });
    for (const { code } of pending) {
      try {
        await this.finalize(code);
      } catch {
        this.logger.warn('Bank Hub order finalization will be retried.');
      }
    }
  }

  async finalize(code: string) {
    const payment = await this.prisma.bookingPayment.findFirst({
      where: { code, verificationEnabled: true, submittedAt: null, completionFailedAt: null },
    });
    if (!payment?.paidAt || payment.submittedAt || payment.completionFailedAt) return;
    const request = checkoutRequestSchema.safeParse(payment.checkoutRequest);
    if (!request.success) {
      await this.flagForReview(code);
      return;
    }

    const paymentFields = { paymentCode: code, expectedTotalPrice: payment.amount };
    try {
      if (request.data.kind === 'booking') {
        await this.bookings.createBooking(payment.customerId, {
          ...request.data.input,
          ...paymentFields,
        });
      } else {
        await this.recurring.create(payment.customerId, {
          ...request.data.input,
          ...paymentFields,
        });
      }
    } catch (error) {
      // SePay retries transient failures. A business conflict needs manual reconciliation.
      if (!(error instanceof HttpException) || error.getStatus() >= 500) throw error;
      await this.flagForReview(code);
    }
  }

  private async flagForReview(code: string) {
    await this.prisma.bookingPayment.updateMany({
      where: { code, submittedAt: null, completionFailedAt: null },
      data: { completionFailedAt: new Date() },
    });
  }
}
