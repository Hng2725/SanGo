import { HttpStatus, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { OwnerPaymentSettingsDto, OwnerPaymentSettingsInput } from '@sango/shared';
import { AppException } from '../../common/exceptions/app.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { vietQrBankBin } from '../payments/payment-protocol';

const bankFields = {
  accountNumber: true,
  bankName: true,
} satisfies Prisma.OwnerPaymentSettingsSelect;

@Injectable()
export class OwnerPaymentSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(
    ownerId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<OwnerPaymentSettingsDto | null> {
    return db.ownerPaymentSettings.findUnique({ where: { ownerId }, select: bankFields });
  }

  async save(ownerId: string, bank: OwnerPaymentSettingsInput): Promise<OwnerPaymentSettingsDto> {
    const normalizedAccount = bank.accountNumber.trim();
    const normalizedBank = bank.bankName.trim();
    const targetBin = vietQrBankBin(normalizedBank);

    const others = await this.prisma.ownerPaymentSettings.findMany({
      where: {
        accountNumber: normalizedAccount,
        ownerId: { not: ownerId },
      },
      select: { bankName: true },
    });
    const duplicate = others.some((row) => {
      const rowBin = vietQrBankBin(row.bankName);
      if (targetBin && rowBin) return targetBin === rowBin;
      return row.bankName.trim().toLowerCase() === normalizedBank.toLowerCase();
    });
    if (duplicate) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'CONFLICT',
        'Số tài khoản ngân hàng này đã được liên kết với một chủ sân khác',
      );
    }

    const sanitized = { accountNumber: normalizedAccount, bankName: normalizedBank };
    return this.prisma.ownerPaymentSettings.upsert({
      where: { ownerId },
      create: { ...sanitized, ownerId },
      update: sanitized,
      select: bankFields,
    });
  }
}
