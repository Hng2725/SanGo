import { HttpStatus, Injectable } from '@nestjs/common';
import type { OwnerPaymentSettings, Prisma } from '@prisma/client';
import {
  PAYMENT_QR_MIME_TYPES,
  isOneOf,
  type OwnerPaymentSettingsDto,
  type OwnerPaymentSettingsInput,
} from '@sango/shared';
import { AppException } from '../../common/exceptions/app.exception';
import { PrismaService } from '../../prisma/prisma.service';

interface EncodedQrImage {
  mimetype: string;
  buffer: Buffer;
}

function toDto(settings: OwnerPaymentSettings): OwnerPaymentSettingsDto {
  const { accountNumber, bankName, qrImage, qrMimeType } = settings;
  return {
    accountNumber,
    bankName,
    qrImageDataUrl:
      qrImage && isOneOf(PAYMENT_QR_MIME_TYPES, qrMimeType)
        ? `data:${qrMimeType};base64,${Buffer.from(qrImage).toString('base64')}`
        : null,
  };
}

@Injectable()
export class OwnerPaymentSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(
    ownerId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<OwnerPaymentSettingsDto | null> {
    const settings = await db.ownerPaymentSettings.findUnique({ where: { ownerId } });
    return settings ? toDto(settings) : null;
  }

  async save(
    ownerId: string,
    { qrAction, ...bankDetails }: OwnerPaymentSettingsInput,
    image?: EncodedQrImage,
  ): Promise<OwnerPaymentSettingsDto> {
    if (qrAction === 'remove' && image) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Chọn tải ảnh mới hoặc xóa ảnh mã QR.',
      );
    }

    const qrFields = image
      ? { qrImage: Uint8Array.from(image.buffer), qrMimeType: image.mimetype }
      : qrAction === 'remove'
        ? { qrImage: null, qrMimeType: null }
        : {};
    const fields = { ...bankDetails, ...qrFields };
    const settings = await this.prisma.ownerPaymentSettings.upsert({
      where: { ownerId },
      create: { ...fields, ownerId },
      update: fields,
    });
    return toDto(settings);
  }
}
