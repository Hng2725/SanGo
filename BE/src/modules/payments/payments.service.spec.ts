import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { mockDeep } from 'jest-mock-extended';
import type { BookingPayment } from '@prisma/client';
import { AppEvents } from '../../common/events/app-events';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { PaymentsService } from './payments.service';

describe('PaymentsService SePay reconciliation', () => {
  const code = 'SGA1B2C3D4E5F60718';
  const prisma = mockDeep<PrismaService>();
  const eventEmitter = mockDeep<EventEmitter2>();
  const config = new ConfigService<Partial<Env>>({
    SEPAY_WEBHOOK_SECRET: 'test-key',
    SEPAY_OWNER_ID: 'owner-1',
    SEPAY_ACCOUNT_NUMBER: '0123456789',
    SEPAY_BANK_BIN: '970422',
  });
  const service = new PaymentsService(prisma, config, eventEmitter);
  const record: BookingPayment = {
    code,
    customerId: 'customer-1',
    quoteKey: 'quote',
    accountNumber: '0123456789',
    bankBin: '970422',
    amount: 300_000,
    verificationEnabled: true,
    createdAt: new Date('2026-12-09T10:00:00.000Z'),
    expiresAt: new Date('2026-12-09T10:05:00.000Z'),
    submittedAt: null,
    transactionId: null,
    transferAt: null,
    receivedAmount: null,
    paidAt: null,
    checkoutRequest: null,
    completionFailedAt: null,
    failureReason: null,
    resolvedAt: null,
    resolvedById: null,
    resolutionNote: null,
    bankHubMode: null,
    bankHubAccountXid: null,
  };
  const transfer = {
    id: 1234,
    gateway: 'MBBank',
    transactionDate: '2026-12-09 17:04:00',
    accountNumber: record.accountNumber,
    code: null,
    content: `MB ${code}`,
    transferType: 'in' as const,
    transferAmount: 300_000,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.bookingPayment.findUnique.mockResolvedValue(record);
    prisma.bookingPayment.updateMany.mockResolvedValue({ count: 1 });
    prisma.paymentTransaction.create.mockResolvedValue({} as never);
    prisma.paymentTransaction.findMany.mockResolvedValue([]);
  });

  it('accepts a matching credit inside the quote window, records PaymentTransaction and updates BookingPayment', async () => {
    await expect(service.reconcile(transfer, new Date('2026-12-09T10:08:00.000Z'))).resolves.toBe(
      code,
    );
    expect(prisma.paymentTransaction.create.mock.calls[0]?.[0].data).toMatchObject({
      paymentCode: code,
      providerTransactionId: '1234',
      amount: 300_000,
      status: 'MATCHED',
    });
    expect(prisma.bookingPayment.updateMany.mock.calls[0]?.[0]).toEqual({
      where: { code, transactionId: null },
      data: {
        transactionId: '1234',
        transferAt: new Date('2026-12-09T10:04:00.000Z'),
        receivedAmount: 300_000,
        paidAt: new Date('2026-12-09T10:04:00.000Z'),
      },
    });
    expect(eventEmitter.emit.mock.calls).toHaveLength(0);
  });

  it.each([
    { change: { transferAmount: 299_000 }, expectedStatus: 'UNDERPAID' },
    { change: { transferAmount: 350_000 }, expectedStatus: 'OVERPAID' },
    { change: { transactionDate: '2026-12-09 17:06:00' }, expectedStatus: 'LATE' },
  ])(
    'records $expectedStatus transaction, sets failureReason and emits PaymentNeedsReview',
    async ({ change, expectedStatus }) => {
      await service.reconcile({ ...transfer, ...change }, new Date('2026-12-09T10:08:00.000Z'));
      expect(prisma.paymentTransaction.create.mock.calls[0]?.[0].data.status).toBe(expectedStatus);
      expect(prisma.bookingPayment.updateMany.mock.calls[0]?.[0].data.paidAt).toBeNull();
      expect(prisma.bookingPayment.updateMany.mock.calls[0]?.[0].data.failureReason).toBeTruthy();
      expect(eventEmitter.emit.mock.calls[0]?.[0]).toBe(AppEvents.PaymentNeedsReview);
      expect(eventEmitter.emit.mock.calls[0]?.[1]).toMatchObject({ paymentCode: code });
    },
  );

  it('records a 2nd follow-up transfer and marks paid when in-window sum matches exact amount', async () => {
    prisma.bookingPayment.findUnique.mockResolvedValue({
      ...record,
      transactionId: '1234',
      receivedAmount: 200_000,
      paidAt: null,
      failureReason: 'Chuyển thiếu tiền',
    });
    prisma.paymentTransaction.findMany.mockResolvedValue([
      { amount: 200_000, status: 'UNDERPAID' } as never,
    ]);

    await expect(
      service.reconcile(
        { ...transfer, id: 1235, transferAmount: 100_000 },
        new Date('2026-12-09T10:04:30.000Z'),
      ),
    ).resolves.toBe(code);
    expect(prisma.paymentTransaction.create.mock.calls[0]?.[0].data).toMatchObject({
      providerTransactionId: '1235',
      amount: 100_000,
      status: 'MATCHED',
    });
    expect(prisma.bookingPayment.updateMany.mock.calls[0]?.[0].data).toMatchObject({
      receivedAmount: 300_000,
      failureReason: null,
    });
  });

  it('records a duplicate transfer for an already-paid payment as DUPLICATE and emits PaymentNeedsReview', async () => {
    prisma.bookingPayment.findUnique.mockResolvedValue({
      ...record,
      transactionId: '1234',
      paidAt: new Date('2026-12-09T10:04:00.000Z'),
      receivedAmount: 300_000,
    });

    await expect(
      service.reconcile({ ...transfer, id: 9999 }, new Date('2026-12-09T10:04:30.000Z')),
    ).resolves.toBeUndefined();
    expect(prisma.paymentTransaction.create.mock.calls[0]?.[0].data.status).toBe('DUPLICATE');
    expect(eventEmitter.emit.mock.calls[0]?.[0]).toBe(AppEvents.PaymentNeedsReview);
    expect(eventEmitter.emit.mock.calls[0]?.[1]).toMatchObject({ paymentCode: code });
  });

  it('allows claim() for verified paid payments even after expiresAt has passed', async () => {
    prisma.bookingPayment.updateMany.mockResolvedValue({ count: 1 });
    prisma.bookingPayment.findUnique.mockResolvedValue({
      ...record,
      verificationEnabled: true,
      paidAt: new Date('2026-12-09T10:04:00.000Z'),
    });

    const result = await service.claim(
      prisma,
      code,
      'customer-1',
      'hold:h1',
      300_000,
      new Date('2026-12-09T10:06:00.000Z'),
      true,
    );
    expect(result).toEqual({ verifiedPaid: true });
    const where = prisma.bookingPayment.updateMany.mock.calls[0]?.[0].where;
    expect(where?.expiresAt).toBeUndefined();
  });

  it.each([{ gateway: 'ACB' }, { accountNumber: '0123456788' }, { content: 'OTHER' }])(
    'ignores unrelated transactions',
    async (change) => {
      await service.reconcile({ ...transfer, ...change }, new Date('2026-12-09T10:08:00.000Z'));
      expect(prisma.bookingPayment.updateMany.mock.calls).toHaveLength(0);
    },
  );

  describe('Bank Hub receiver binding', () => {
    const bankHubConfig = new ConfigService<Partial<Env>>({
      SEPAY_BANK_HUB_MODE: 'production',
      SEPAY_BANK_HUB_CLIENT_ID: 'client',
      SEPAY_BANK_HUB_CLIENT_SECRET: 'secret',
      SEPAY_BANK_HUB_IPN_KEY: 'ipn-key',
      SEPAY_BANK_HUB_EVENT_SECRET: 'event-key',
      SEPAY_ACCOUNT_NUMBER: record.accountNumber,
      SEPAY_BANK_BIN: record.bankBin,
    });
    const bankHub = new PaymentsService(prisma, bankHubConfig, eventEmitter);
    const ipn = {
      transaction_id: '1234',
      account_number: record.accountNumber,
      bank_account_xid: 'verified-owner-account',
      transaction_date: '2026-12-09 17:04:00',
      transfer_type: 'credit' as const,
      content: transfer.content,
      amount: record.amount,
    };
    const now = new Date('2026-12-09T10:08:00.000Z');
    const bankHubRecord = {
      ...record,
      bankHubMode: 'production',
      bankHubAccountXid: ipn.bank_account_xid,
    };

    it('validates provider authentication (IPN and event secret) and marks only a matching credit as paid', async () => {
      expect(() => bankHub.assertBankHubIpn('Apikey wrong')).toThrow();
      expect(() => bankHub.assertBankHubIpn('Apikey ipn-key')).not.toThrow();
      expect(() => bankHub.assertBankHubEventSecret('wrong-secret')).toThrow();
      expect(() => bankHub.assertBankHubEventSecret('event-key')).not.toThrow();

      prisma.bookingPayment.findUnique.mockResolvedValue(bankHubRecord);
      await expect(bankHub.reconcileBankHub(ipn, now)).resolves.toBe(code);
      expect(prisma.bookingPayment.updateMany.mock.calls[0]?.[0].data).toMatchObject({
        transactionId: 'bankhub:production:1234',
        receivedAmount: record.amount,
      });
      prisma.bookingPayment.findUnique.mockResolvedValue({
        ...bankHubRecord,
        transactionId: 'bankhub:production:1234',
        paidAt: now,
      });
      await expect(bankHub.reconcileBankHub(ipn, now)).resolves.toBe(code);
      expect(prisma.bookingPayment.updateMany.mock.calls).toHaveLength(1);
    });

    it('rejects a different account, payment environment, or provider', async () => {
      prisma.bookingPayment.findUnique.mockResolvedValue(bankHubRecord);
      await expect(
        bankHub.reconcileBankHub({ ...ipn, bank_account_xid: 'different-owner' }, now),
      ).resolves.toBeUndefined();
      await expect(bankHub.reconcile(transfer, now)).resolves.toBeUndefined();
      prisma.bookingPayment.findUnique.mockResolvedValue({
        ...bankHubRecord,
        bankHubMode: 'sandbox',
      });
      await expect(bankHub.reconcileBankHub(ipn, now)).resolves.toBeUndefined();
      prisma.bookingPayment.findUnique.mockResolvedValue(record);
      await expect(bankHub.reconcileBankHub(ipn, now)).resolves.toBeUndefined();
      expect(prisma.bookingPayment.updateMany.mock.calls).toHaveLength(0);
    });
  });

  describe('security guards (claim & review resolution)', () => {
    it('blocks cross-owner / cross-court claim when checkoutRequest or owner bank settings mismatch', async () => {
      const now = new Date('2026-12-09T10:02:00.000Z');
      prisma.bookingPayment.updateMany.mockResolvedValueOnce({ count: 1 });
      prisma.bookingPayment.findUnique.mockResolvedValueOnce({
        ...record,
        paidAt: now,
        checkoutRequest: {
          kind: 'booking',
          input: {
            courtId: 'court-owner-a',
            startAt: '2026-12-10T01:00:00.000Z',
            endAt: '2026-12-10T02:00:00.000Z',
          },
        },
      });

      await expect(
        service.claim(prisma, code, 'customer-1', 'hold:h1', 300_000, now, true, {
          ownerId: 'owner-b',
          courtId: 'court-owner-b',
          startAt: '2026-12-10T01:00:00.000Z',
          endAt: '2026-12-10T02:00:00.000Z',
        }),
      ).rejects.toMatchObject({ status: 409, response: { code: 'CONFLICT' } });

      // Matching courtId/time but different owner bank settings -> still rejected
      prisma.bookingPayment.updateMany.mockResolvedValueOnce({ count: 1 });
      prisma.bookingPayment.findUnique.mockResolvedValueOnce({
        ...record,
        paidAt: now,
        checkoutRequest: null,
      });
      prisma.ownerPaymentSettings.findUnique.mockResolvedValueOnce({
        accountNumber: '9999999999',
        bankName: 'Vietcombank',
      } as never);

      await expect(
        service.claim(prisma, code, 'customer-1', 'hold:h1', 300_000, now, false, {
          ownerId: 'owner-b',
          courtId: 'court-owner-b',
        }),
      ).rejects.toMatchObject({ status: 409, response: { code: 'CONFLICT' } });
    });

    it('rejects resolveAdminReview when payment is already resolved or not eligible for review', async () => {
      prisma.bookingPayment.findUnique.mockResolvedValueOnce({
        code,
        resolvedAt: new Date('2026-12-09T11:00:00.000Z'),
      } as never);
      prisma.bookingPayment.findFirst.mockResolvedValueOnce(null);

      await expect(
        service.resolveAdminReview('admin-1', code, { resolutionNote: 'Thử ghi đè' }),
      ).rejects.toMatchObject({ status: 409, response: { code: 'CONFLICT' } });
      expect(prisma.bookingPayment.update.mock.calls).toHaveLength(0);
    });
  });
});
