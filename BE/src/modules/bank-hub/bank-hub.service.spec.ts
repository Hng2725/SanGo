import { HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { mockDeep } from 'jest-mock-extended';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { BankHubClient } from './bank-hub.client';
import { BankHubService } from './bank-hub.service';

describe('Bank Hub owner links', () => {
  const db = mockDeep<PrismaService>();
  const client = mockDeep<BankHubClient>();
  const config = new ConfigService<Partial<Env>>({
    SEPAY_BANK_HUB_MODE: 'sandbox',
    SEPAY_BANK_HUB_CLIENT_ID: 'client',
    SEPAY_BANK_HUB_CLIENT_SECRET: 'secret',
    SEPAY_BANK_HUB_IPN_KEY: 'ipn-key',
    SEPAY_BANK_HUB_EVENT_SECRET: 'event-key',
    APP_URL: 'http://localhost:5173',
  });
  const service = new BankHubService(db, config, client);
  const connection = {
    ownerId: 'owner-a',
    mode: 'sandbox',
    companyXid: 'company-a',
    accountXid: null,
    accountNumber: null,
    bankBin: null,
    active: false,
    revision: 0,
  };
  const settings = {
    ownerId: 'owner-a',
    bankName: 'MBBank',
    accountNumber: '0123456789',
    qrImage: null,
    qrMimeType: null,
  };
  const activeAccount = {
    xid: 'account-a',
    company_xid: 'company-a',
    bank_bin: '970422',
    account_number: settings.accountNumber,
    active: true,
    bank_api_connected: true,
  };

  beforeEach(() => {
    jest.resetAllMocks();
    db.ownerPaymentSettings.findUnique.mockResolvedValue(settings);
    db.bankHubConnection.findUnique.mockResolvedValue(connection);
  });

  it('uses only the caller’s company when updating an account link', async () => {
    client.listAccounts.mockResolvedValue([
      { ...activeAccount, xid: 'other-account', company_xid: 'other-company' },
      { ...activeAccount, xid: 'inactive-account', bank_api_connected: false },
      activeAccount,
    ]);
    await service.refresh('owner-a');
    expect(client.listAccounts.mock.calls[0]).toEqual(['sandbox', 'company-a']);
    expect(db.bankHubConnection.updateMany.mock.calls[0]?.[0]).toEqual({
      where: { ownerId: 'owner-a', mode: 'sandbox', revision: 0 },
      data: {
        accountXid: 'account-a',
        accountNumber: settings.accountNumber,
        bankBin: '970422',
        active: true,
        revision: { increment: 1 },
      },
    });
  });

  it('requires saved bank details before opening a provider link', async () => {
    db.ownerPaymentSettings.findUnique.mockResolvedValue(null);
    await expect(service.link('owner-a')).rejects.toThrow('Vui lòng lưu ngân hàng');
    expect(client.createLink.mock.calls).toHaveLength(0);
  });

  it('rejects unsupported banks with an accurate VietQR/BankHub validation message', async () => {
    db.ownerPaymentSettings.findUnique.mockResolvedValue({
      ...settings,
      bankName: 'HSBC',
    });
    await expect(service.link('owner-a')).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      response: {
        code: 'VALIDATION_ERROR',
        message: 'Ngân hàng này chưa hỗ trợ VietQR / SePay Bank Hub.',
      },
    });
    expect(client.createLink.mock.calls).toHaveLength(0);
  });

  it('maps P2002 on accountXid in refresh to 409 CONFLICT', async () => {
    client.listAccounts.mockResolvedValue([activeAccount]);
    db.bankHubConnection.updateMany.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '6.0.0',
      }),
    );
    await expect(service.refresh('owner-a')).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: {
        code: 'CONFLICT',
        message: 'Tài khoản ngân hàng này đã được liên kết với một tài khoản chủ sân khác.',
      },
    });
  });

  it('retries once cleanly when refresh hits an optimistic revision conflict', async () => {
    client.listAccounts.mockResolvedValue([activeAccount]);
    db.bankHubConnection.findUnique
      .mockResolvedValueOnce({ ...connection, revision: 0 })
      .mockResolvedValueOnce({ ...connection, revision: 1 })
      .mockResolvedValueOnce({
        ...connection,
        accountXid: 'account-a',
        accountNumber: settings.accountNumber,
        bankBin: '970422',
        active: true,
        revision: 2,
      });
    db.bankHubConnection.updateMany
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValueOnce({ count: 1 });

    const status = await service.refresh('owner-a');
    expect(db.bankHubConnection.updateMany.mock.calls).toHaveLength(2);
    expect(db.bankHubConnection.updateMany.mock.calls[1]?.[0]?.where).toEqual({
      ownerId: 'owner-a',
      mode: 'sandbox',
      revision: 1,
    });
    expect(status).toEqual({ mode: 'sandbox', linked: true, canUnlink: true });
  });

  it('creates an owner-scoped provider company and a return URL', async () => {
    db.bankHubConnection.findUnique.mockResolvedValue(null);
    db.bankHubConnection.upsert.mockResolvedValue(connection);
    client.findOrCreateCompany.mockResolvedValue(connection.companyXid);
    await service.link('owner-a');
    expect(db.bankHubConnection.upsert.mock.calls[0]?.[0]).toEqual({
      where: { ownerId_mode: { ownerId: 'owner-a', mode: 'sandbox' } },
      create: { ownerId: 'owner-a', mode: 'sandbox', companyXid: 'company-a' },
      update: {},
    });
    expect(client.createLink.mock.calls[0]).toEqual([
      'sandbox',
      'company-a',
      'http://localhost:5173/owner/revenue?bankhub=linked',
    ]);
  });

  it('keeps a mismatched linked account out of automatic checkout status', async () => {
    db.bankHubConnection.findUnique.mockResolvedValue({
      ...connection,
      accountXid: 'linked-account',
      accountNumber: '0123456788',
      bankBin: '970422',
      active: true,
    });
    await expect(service.getStatus('owner-a')).resolves.toEqual({
      mode: 'sandbox',
      linked: false,
      canUnlink: true,
    });
  });

  it('only accepts authenticated disconnect events', async () => {
    await expect(
      service.handleEvent('wrong', 'BANK_ACCOUNT_UNLINKED', 'account-a'),
    ).rejects.toThrow();
    expect(db.bankHubConnection.updateMany.mock.calls).toHaveLength(0);
    await service.handleEvent('event-key', 'BANK_ACCOUNT_UNLINKED', 'account-a');
    expect(db.bankHubConnection.updateMany.mock.calls[0]?.[0]).toEqual({
      where: { mode: 'sandbox', accountXid: 'account-a' },
      data: { active: false, revision: { increment: 1 } },
    });
  });

  it('handles BANK_ACCOUNT_LINKED and BANK_ACCOUNT_ACTIVATED events', async () => {
    db.bankHubConnection.findUnique.mockResolvedValueOnce(connection);
    await service.handleEvent('event-key', 'BANK_ACCOUNT_LINKED', 'account-a', 'company-a');
    expect(db.bankHubConnection.findUnique.mock.calls[0]?.[0]).toEqual({
      where: { mode_companyXid: { mode: 'sandbox', companyXid: 'company-a' } },
    });
    expect(db.bankHubConnection.updateMany.mock.calls[0]?.[0]).toEqual({
      where: { ownerId: 'owner-a', mode: 'sandbox', revision: 0 },
      data: { accountXid: 'account-a', active: true, revision: { increment: 1 } },
    });

    await service.handleEvent('event-key', 'BANK_ACCOUNT_ACTIVATED', 'account-a');
    expect(db.bankHubConnection.updateMany.mock.calls[1]?.[0]).toEqual({
      where: { mode: 'sandbox', accountXid: 'account-a' },
      data: { active: true, revision: { increment: 1 } },
    });
  });
});
