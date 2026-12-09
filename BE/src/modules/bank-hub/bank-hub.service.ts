import { createHash } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { findVietnameseBankBin, type BankHubMode, type BankHubStatusDto } from '@sango/shared';
import { AppException } from '../../common/exceptions/app.exception';
import { isPrismaUniqueError } from '../../common/utils/prisma-errors';
import type { Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { BankHubClient } from './bank-hub.client';
import { assertBankHubSecret, bankHubMode } from './bank-hub.config';

@Injectable()
export class BankHubService {
  private readonly logger = new Logger(BankHubService.name);

  constructor(
    private readonly db: PrismaService,
    private readonly config: ConfigService<Env>,
    private readonly client: BankHubClient,
  ) {}

  async getStatus(ownerId: string): Promise<BankHubStatusDto> {
    const mode = bankHubMode(this.config);
    if (!mode) return { mode: null, linked: false, canUnlink: false };
    const [connection, settings] = await Promise.all([
      this.getConnection(ownerId, mode),
      this.getSettings(ownerId),
    ]);
    const canUnlink = Boolean(connection?.active && connection.accountXid);
    return {
      mode,
      linked:
        canUnlink &&
        settings !== null &&
        connection?.accountNumber === settings.accountNumber &&
        connection.bankBin === findVietnameseBankBin(settings.bankName),
      canUnlink,
    };
  }

  async link(ownerId: string) {
    const mode = this.requireMode();
    const settings = await this.getSettings(ownerId);
    if (!settings) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Vui lòng lưu ngân hàng và số tài khoản nhận tiền trước.',
      );
    }
    if (!findVietnameseBankBin(settings.bankName)) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Ngân hàng này chưa hỗ trợ VietQR / SePay Bank Hub.',
      );
    }
    let connection = await this.getConnection(ownerId, mode);
    if (connection) {
      const status = await this.refresh(ownerId);
      if (status.canUnlink) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'CONFLICT',
          'Vui lòng ngắt liên kết tài khoản hiện tại trước.',
        );
      }
    } else {
      // SePay requires a unique company name. Reuse it if a previous attempt lost the response.
      const name = 'SanGo ' + createHash('sha256').update(ownerId).digest('hex').slice(0, 24);
      const companyXid = await this.client.findOrCreateCompany(mode, name);
      connection = await this.db.bankHubConnection.upsert({
        where: { ownerId_mode: { ownerId, mode } },
        create: { ownerId, mode, companyXid },
        update: {},
      });
    }
    return this.client.createLink(mode, connection.companyXid, this.callback('linked'));
  }

  async unlink(ownerId: string) {
    const mode = this.requireMode();
    const connection = await this.getConnection(ownerId, mode);
    if (!connection?.active || !connection.accountXid) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'CONFLICT',
        'Tài khoản chưa liên kết SePay Bank Hub.',
      );
    }
    return this.client.createLink(
      mode,
      connection.companyXid,
      this.callback('unlinked'),
      connection.accountXid,
    );
  }

  async refresh(ownerId: string) {
    const mode = this.requireMode();
    for (let attempt = 0; attempt < 2; attempt++) {
      const connection = await this.getConnection(ownerId, mode);
      if (!connection) break;
      const [accounts, settings] = await Promise.all([
        this.client.listAccounts(mode, connection.companyXid),
        this.getSettings(ownerId),
      ]);
      const bankBin = settings ? findVietnameseBankBin(settings.bankName) : undefined;
      const activeAccounts = accounts.filter(
        (account) =>
          account.company_xid === connection.companyXid &&
          account.active &&
          account.bank_api_connected,
      );
      const match = activeAccounts.find(
        (account) =>
          account.bank_bin === bankBin && account.account_number === settings?.accountNumber,
      );
      // Keep the previous active association manageable even if the owner changed payment settings.
      const account =
        match ??
        activeAccounts.find((item) => item.xid === connection.accountXid) ??
        activeAccounts[0];
      try {
        const updated = await this.db.bankHubConnection.updateMany({
          where: { ownerId, mode, revision: connection.revision },
          data: {
            accountXid: account?.xid ?? null,
            accountNumber: account?.account_number ?? null,
            bankBin: account?.bank_bin ?? null,
            active: Boolean(account),
            revision: { increment: 1 },
          },
        });
        if (updated && updated.count === 0) {
          continue;
        }
        break;
      } catch (error) {
        if (isPrismaUniqueError(error)) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'CONFLICT',
            'Tài khoản ngân hàng này đã được liên kết với một tài khoản chủ sân khác.',
          );
        }
        throw error;
      }
    }
    return this.getStatus(ownerId);
  }

  async handleEvent(
    secret: string | undefined,
    event: string,
    accountXid?: string,
    companyXid?: string,
  ) {
    const mode = bankHubMode(this.config);
    assertBankHubSecret(mode && this.config.get<string>('SEPAY_BANK_HUB_EVENT_SECRET'), secret);
    if (!mode) return;
    if (accountXid && (event === 'BANK_ACCOUNT_UNLINKED' || event === 'BANK_ACCOUNT_INACTIVATED')) {
      await this.db.bankHubConnection.updateMany({
        where: { mode, accountXid },
        data: { active: false, revision: { increment: 1 } },
      });
      return;
    }
    if (event === 'BANK_ACCOUNT_LINKED' || event === 'BANK_ACCOUNT_ACTIVATED') {
      if (companyXid) {
        const connection = await this.db.bankHubConnection.findUnique({
          where: { mode_companyXid: { mode, companyXid } },
        });
        if (!connection) return;
        try {
          await this.db.bankHubConnection.updateMany({
            where: { ownerId: connection.ownerId, mode, revision: connection.revision },
            data: {
              ...(accountXid ? { accountXid } : {}),
              active: true,
              revision: { increment: 1 },
            },
          });
        } catch (error) {
          if (!isPrismaUniqueError(error)) throw error;
          this.logger.warn(`BankHub conflict on ${event} for companyXid=${companyXid}`);
        }
        return;
      }
      if (accountXid) {
        await this.db.bankHubConnection.updateMany({
          where: { mode, accountXid },
          data: { active: true, revision: { increment: 1 } },
        });
      }
    }
  }

  private getConnection(ownerId: string, mode: BankHubMode) {
    return this.db.bankHubConnection.findUnique({ where: { ownerId_mode: { ownerId, mode } } });
  }

  private getSettings(ownerId: string) {
    return this.db.ownerPaymentSettings.findUnique({
      where: { ownerId },
      select: { accountNumber: true, bankName: true },
    });
  }

  private requireMode() {
    const mode = bankHubMode(this.config);
    if (!mode) {
      throw new AppException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'INTERNAL_ERROR',
        'SanGo chưa bật SePay Bank Hub.',
      );
    }
    return mode;
  }

  private callback(action: 'linked' | 'unlinked') {
    return new URL('/owner/revenue?bankhub=' + action, this.config.getOrThrow<string>('APP_URL'))
      .href;
  }
}
