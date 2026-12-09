import { ConfigService } from '@nestjs/config';
import { mockDeep } from 'jest-mock-extended';
import type { BookingPayment } from '@prisma/client';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { PaymentsService } from './payments.service';

describe('PaymentsService SePay reconciliation', () => {
  const code = 'SGA1B2C3D4E5F60718';
  const prisma = mockDeep<PrismaService>();
  const config = new ConfigService<Partial<Env>>({
    SEPAY_WEBHOOK_SECRET: 'test-key',
    SEPAY_OWNER_ID: 'owner-1',
    SEPAY_ACCOUNT_NUMBER: '0123456789',
    SEPAY_BANK_BIN: '970422',
  });
  const service = new PaymentsService(prisma, config);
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
  });

  it('accepts a matching credit inside the quote window and only updates an unprocessed payment', async () => {
    await service.reconcile(transfer, new Date('2026-12-09T10:08:00.000Z'));
    expect(prisma.bookingPayment.updateMany.mock.calls[0]?.[0]).toEqual({
      where: { code, transactionId: null },
      data: {
        transactionId: '1234',
        transferAt: new Date('2026-12-09T10:04:00.000Z'),
        receivedAmount: 300_000,
        paidAt: new Date('2026-12-09T10:04:00.000Z'),
      },
    });
  });

  it.each([{ transferAmount: 299_000 }, { transactionDate: '2026-12-09 17:06:00' }])(
    'records unmatched amounts and late credits for review',
    async (change) => {
      await service.reconcile({ ...transfer, ...change }, new Date('2026-12-09T10:08:00.000Z'));
      expect(prisma.bookingPayment.updateMany.mock.calls[0]?.[0].data.paidAt).toBeNull();
    },
  );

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
    const bankHub = new PaymentsService(prisma, bankHubConfig);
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

    it('validates provider authentication and marks only a matching credit as paid', async () => {
      expect(() => bankHub.assertBankHubIpn('Apikey wrong')).toThrow();
      expect(() => bankHub.assertBankHubIpn('Apikey ipn-key')).not.toThrow();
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
});
