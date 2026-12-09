import { mockDeep } from 'jest-mock-extended';
import type { PrismaService } from '../../prisma/prisma.service';
import { OwnerPaymentSettingsService } from './owner-payment-settings.service';

const bank = { bankName: 'Vietcombank', accountNumber: '00123456' };
const ownerId = 'owner-a';
const select = { accountNumber: true, bankName: true };

it('reads only the caller’s bank details', async () => {
  const prisma = mockDeep<PrismaService>();
  const service = new OwnerPaymentSettingsService(prisma);
  const find = jest
    .spyOn(prisma.ownerPaymentSettings, 'findUnique')
    .mockResolvedValue(bank as never);
  await expect(service.get(ownerId)).resolves.toEqual(bank);
  expect(find).toHaveBeenCalledWith({ where: { ownerId }, select });
});

it('updates the owner bank details and preserves the account number as text', async () => {
  const prisma = mockDeep<PrismaService>();
  const service = new OwnerPaymentSettingsService(prisma);
  const upsert = jest.spyOn(prisma.ownerPaymentSettings, 'upsert').mockResolvedValue(bank as never);
  await service.save(ownerId, bank);
  expect(upsert).toHaveBeenCalledWith({
    where: { ownerId },
    create: { ...bank, ownerId },
    update: bank,
    select,
  });
});
