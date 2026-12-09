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
  prisma.ownerPaymentSettings.findMany.mockResolvedValue([]);
  const upsert = jest.spyOn(prisma.ownerPaymentSettings, 'upsert').mockResolvedValue(bank as never);
  await service.save(ownerId, bank);
  expect(upsert).toHaveBeenCalledWith({
    where: { ownerId },
    create: { ...bank, ownerId },
    update: bank,
    select,
  });
});

it('rejects duplicate bank account already registered by another owner with 409 CONFLICT', async () => {
  const prisma = mockDeep<PrismaService>();
  const service = new OwnerPaymentSettingsService(prisma);
  prisma.ownerPaymentSettings.findMany.mockResolvedValue([{ bankName: 'Vietcombank' }] as never);

  await expect(service.save('owner-b', bank)).rejects.toMatchObject({
    status: 409,
    response: { code: 'CONFLICT' },
  });
  expect(prisma.ownerPaymentSettings.upsert.mock.calls).toHaveLength(0);
});
