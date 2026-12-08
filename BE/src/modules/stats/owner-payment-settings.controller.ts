import {
  Controller,
  Get,
  Header,
  HttpStatus,
  ParseFilePipeBuilder,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  MAX_PAYMENT_QR_BYTES,
  ownerPaymentSettingsSchema,
  PAYMENT_QR_FILE_ERROR,
  PAYMENT_QR_MIME_TYPES,
  type AuthUser,
  type OwnerPaymentSettingsInput,
} from '@sango/shared';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { ZodBody } from '../../common/decorators/zod.decorators';
import { AppException } from '../../common/exceptions/app.exception';
import { OwnerPaymentSettingsService } from './owner-payment-settings.service';

const qrValidationPipe = new ParseFilePipeBuilder()
  .addMaxSizeValidator({ maxSize: MAX_PAYMENT_QR_BYTES + 1 })
  .addFileTypeValidator({
    fileType: new RegExp(`^(?:${PAYMENT_QR_MIME_TYPES.join('|')})$`),
    overrideMimeType: true,
  })
  .build({
    fileIsRequired: false,
    exceptionFactory: () =>
      new AppException(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', PAYMENT_QR_FILE_ERROR),
  });

@Roles('OWNER')
@Controller('owner/stats/payment-settings')
export class OwnerPaymentSettingsController {
  constructor(private readonly settings: OwnerPaymentSettingsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  get(@CurrentUser() user: AuthUser) {
    return this.settings.get(user.id);
  }

  @Put()
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(
    FileInterceptor('qrImage', {
      limits: { files: 1, fileSize: MAX_PAYMENT_QR_BYTES + 1, fields: 3, fieldSize: 1024 },
    }),
  )
  save(
    @CurrentUser() user: AuthUser,
    @ZodBody(ownerPaymentSettingsSchema) input: OwnerPaymentSettingsInput,
    @UploadedFile(qrValidationPipe) image?: { mimetype: string; buffer: Buffer },
  ) {
    return this.settings.save(user.id, input, image);
  }
}
