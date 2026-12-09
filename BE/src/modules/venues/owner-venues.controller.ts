import {
  Controller,
  createParamDecorator,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  ParseFilePipeBuilder,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import {
  createVenueSchema,
  MAX_VENUE_IMAGE_BYTES,
  MAX_VENUE_IMAGES,
  openingHoursSchema,
  updateVenueSchema,
  VENUE_IMAGE_MIME_TYPES,
  type AuthUser,
  type CreateVenueInput,
  type OpeningHourDto,
  type OpeningHoursInput,
  type OwnerVenueDetailDto,
  type UpdateVenueInput,
  type VenueDto,
} from '@sango/shared';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { ZodBody } from '../../common/decorators/zod.decorators';
import { AppException } from '../../common/exceptions/app.exception';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { VenuesService, type VenueImageFile } from './venues.service';

const VenueBody = createParamDecorator((_data, context): unknown => {
  const request = context.switchToHttp().getRequest<Request>();
  if (!request.is('multipart/form-data')) return request.body as unknown;

  const body = request.body as { venue?: unknown } | undefined;
  if (typeof body?.venue === 'string') {
    try {
      return JSON.parse(body.venue) as unknown;
    } catch {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Thông tin cụm sân không hợp lệ',
      );
    }
  }
  throw new AppException(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Thiếu thông tin cụm sân');
});

const VenueImageUpload = FilesInterceptor('images', MAX_VENUE_IMAGES, {
  limits: {
    files: MAX_VENUE_IMAGES,
    fileSize: MAX_VENUE_IMAGE_BYTES + 1,
    fields: 10,
    fieldSize: 64 * 1024,
  },
});

const venueImageValidation = new ParseFilePipeBuilder()
  .addMaxSizeValidator({ maxSize: MAX_VENUE_IMAGE_BYTES + 1 })
  .addFileTypeValidator({
    fileType: new RegExp(`^(?:${VENUE_IMAGE_MIME_TYPES.join('|')})$`),
    overrideMimeType: true,
  })
  .build({
    fileIsRequired: false,
    exceptionFactory: () =>
      new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP, tối đa 2 MB mỗi ảnh.',
      ),
  });

@Roles('OWNER')
@Controller('owner/venues')
export class OwnerVenuesController {
  constructor(private readonly venuesService: VenuesService) {}

  @Get()
  async listMine(@CurrentUser() user: AuthUser): Promise<VenueDto[]> {
    return this.venuesService.listMine(user.id);
  }

  @Post()
  @UseInterceptors(VenueImageUpload)
  async create(
    @CurrentUser() user: AuthUser,
    @VenueBody(undefined, new ZodValidationPipe(createVenueSchema)) body: CreateVenueInput,
    @UploadedFiles(venueImageValidation) images?: VenueImageFile[],
  ): Promise<OwnerVenueDetailDto> {
    return this.venuesService.create(user.id, body, images);
  }

  @Get(':id')
  async getMine(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<OwnerVenueDetailDto> {
    return this.venuesService.getMine(id, user.id);
  }

  @Patch(':id')
  @UseInterceptors(VenueImageUpload)
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @VenueBody(undefined, new ZodValidationPipe(updateVenueSchema)) body: UpdateVenueInput,
    @UploadedFiles(venueImageValidation) images?: VenueImageFile[],
  ): Promise<OwnerVenueDetailDto> {
    return this.venuesService.update(id, user.id, body, images);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async hide(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.venuesService.hide(id, user.id);
  }

  @Patch(':id/reopen')
  @HttpCode(HttpStatus.NO_CONTENT)
  async reopen(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.venuesService.reopen(id, user.id);
  }

  @Put(':id/opening-hours')
  async replaceOpeningHours(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @ZodBody(openingHoursSchema) body: OpeningHoursInput,
  ): Promise<OpeningHourDto[]> {
    return this.venuesService.replaceOpeningHours(id, user.id, body);
  }
}
