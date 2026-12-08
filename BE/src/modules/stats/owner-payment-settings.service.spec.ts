import { mockDeep } from 'jest-mock-extended';
import type { PrismaService } from '../../prisma/prisma.service';
import { OwnerPaymentSettingsService } from './owner-payment-settings.service';

const bank = { bankName: 'Vietcombank', accountNumber: '00123456' };
const ownerId = 'owner-a';

it('reads only the settings owned by the caller', async () => {
  const prisma = mockDeep<PrismaService>();
  const service = new OwnerPaymentSettingsService(prisma);
  const find = jest.spyOn(prisma.ownerPaymentSettings, 'findUnique').mockResolvedValue({
    ...bank,
    ownerId,
    qrImage: Uint8Array.from([1, 2, 3]),
    qrMimeType: 'image/png',
  });

  await expect(service.get(ownerId)).resolves.toEqual({
    ...bank,
    qrImageDataUrl: 'data:image/png;base64,AQID',
  });
  expect(find).toHaveBeenCalledWith({ where: { ownerId } });
});

it('updates bank details without overwriting an existing QR when no file is sent', async () => {
  const prisma = mockDeep<PrismaService>();
  const service = new OwnerPaymentSettingsService(prisma);
  const upsert = jest.spyOn(prisma.ownerPaymentSettings, 'upsert').mockResolvedValue({
    ...bank,
    ownerId,
    qrImage: null,
    qrMimeType: null,
  });

  await service.save(ownerId, bank);

  expect(upsert).toHaveBeenCalledWith({
    where: { ownerId },
    create: { ...bank, ownerId },
    update: bank,
  });
});

it('replaces or deletes the QR only when requested', async () => {
  const prisma = mockDeep<PrismaService>();
  const service = new OwnerPaymentSettingsService(prisma);
  const image = { mimetype: 'image/png', buffer: Buffer.from([1, 2, 3]) };
  const upsert = jest.spyOn(prisma.ownerPaymentSettings, 'upsert').mockResolvedValue({
    ...bank,
    ownerId,
    qrImage: null,
    qrMimeType: null,
  });

  await service.save(ownerId, bank, image);
  expect(upsert).toHaveBeenLastCalledWith({
    where: { ownerId },
    create: { ...bank, ownerId, qrImage: Uint8Array.from(image.buffer), qrMimeType: 'image/png' },
    update: { ...bank, qrImage: Uint8Array.from(image.buffer), qrMimeType: 'image/png' },
  });

  await service.save(ownerId, { ...bank, qrAction: 'remove' });
  expect(upsert).toHaveBeenLastCalledWith({
    where: { ownerId },
    create: { ...bank, ownerId, qrImage: null, qrMimeType: null },
    update: { ...bank, qrImage: null, qrMimeType: null },
  });
});
