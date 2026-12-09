import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { OwnerPaymentSettingsDto, OwnerPaymentSettingsInput } from '@sango/shared';
import { PrismaService } from '../../prisma/prisma.service';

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
    return this.prisma.ownerPaymentSettings.upsert({
      where: { ownerId },
      create: { ...bank, ownerId },
      update: bank,
      select: bankFields,
    });
  }
}
