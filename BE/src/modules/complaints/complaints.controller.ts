import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import {
  adminComplaintsQuerySchema,
  appealComplaintSchema,
  createComplaintSchema,
  idSchema,
  MAX_COMPLAINT_VIDEO_BYTES,
  myComplaintsQuerySchema,
  supplementComplaintSchema,
  updateComplaintSchema,
  type AdminComplaintsQuery,
  type AppealComplaintInput,
  type AuthUser,
  type CreateComplaintInput,
  type MyComplaintsQuery,
  type SupplementComplaintInput,
  type UpdateComplaintInput,
} from '@sango/shared';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { ZodBody, ZodParam, ZodQuery } from '../../common/decorators/zod.decorators';
import { RateLimit } from '../../common/guards/rate-limit.guard';
import { ComplaintsService } from './complaints.service';

@Controller()
export class ComplaintsController {
  constructor(private readonly complaintsService: ComplaintsService) {}

  @Post('complaints/attachments')
  @Roles('CUSTOMER')
  @RateLimit(20, 3600)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { files: 1, fileSize: MAX_COMPLAINT_VIDEO_BYTES + 1 },
    }),
  )
  uploadAttachment(
    @CurrentUser() user: AuthUser,
    @UploadedFile()
    file?: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
  ) {
    return this.complaintsService.uploadAttachment(user.id, file);
  }

  @Get('complaints/attachments/:filename')
  @Roles('CUSTOMER', 'OWNER', 'ADMIN')
  async serveAttachment(
    @Param('filename') filename: string,
    @CurrentUser() user: AuthUser,
    @Res() res: Response,
  ) {
    const filePath = await this.complaintsService.authorizeAttachment(filename, user);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(filePath, (err) => {
      if (err && !res.headersSent) {
        res.status(HttpStatus.NOT_FOUND).json({
          statusCode: HttpStatus.NOT_FOUND,
          error: 'Not Found',
          code: 'NOT_FOUND',
          message: 'Tệp minh chứng không tồn tại',
        });
      }
    });
  }

  @Delete('complaints/attachments/:filename')
  @Roles('CUSTOMER')
  removeAttachment(@Param('filename') filename: string, @CurrentUser() user: AuthUser) {
    return this.complaintsService.removePendingAttachment(filename, user.id);
  }

  @Post('complaints')
  @Roles('CUSTOMER')
  @RateLimit(5, 3600)
  @HttpCode(HttpStatus.CREATED)
  create(
    @CurrentUser() user: AuthUser,
    @ZodBody(createComplaintSchema) body: CreateComplaintInput,
  ) {
    return this.complaintsService.create(user.id, body);
  }

  @Get('me/complaints')
  @Roles('CUSTOMER')
  listMine(
    @CurrentUser() user: AuthUser,
    @ZodQuery(myComplaintsQuerySchema) query: MyComplaintsQuery,
  ) {
    return this.complaintsService.listMine(user.id, query);
  }

  @Get('complaints/notifications')
  @Roles('CUSTOMER', 'OWNER', 'ADMIN')
  notifications(@CurrentUser() user: AuthUser) {
    return this.complaintsService.notifications(user.id);
  }

  @Patch('complaints/notifications/read')
  @Roles('CUSTOMER', 'OWNER', 'ADMIN')
  markRead(@CurrentUser() user: AuthUser) {
    return this.complaintsService.markNotificationsRead(user.id);
  }

  @Get('complaints/:id')
  @Roles('CUSTOMER', 'OWNER', 'ADMIN')
  getOne(@ZodParam('id', idSchema) id: string, @CurrentUser() user: AuthUser) {
    return this.complaintsService.getDetail(id, user);
  }

  @Post('complaints/:id/appeal')
  @Roles('CUSTOMER')
  @HttpCode(HttpStatus.OK)
  appeal(
    @ZodParam('id', idSchema) id: string,
    @CurrentUser() user: AuthUser,
    @ZodBody(appealComplaintSchema) body: AppealComplaintInput,
  ) {
    return this.complaintsService.appeal(id, user, body);
  }

  @Post('complaints/:id/supplement')
  @Roles('CUSTOMER')
  @HttpCode(HttpStatus.OK)
  supplement(
    @ZodParam('id', idSchema) id: string,
    @CurrentUser() user: AuthUser,
    @ZodBody(supplementComplaintSchema) body: SupplementComplaintInput,
  ) {
    return this.complaintsService.supplement(id, user, body);
  }

  @Get('owner/complaints')
  @Roles('OWNER')
  ownerList(
    @CurrentUser() user: AuthUser,
    @ZodQuery(adminComplaintsQuerySchema) query: AdminComplaintsQuery,
  ) {
    return this.complaintsService.manageList(user, query);
  }

  @Get('owner/complaints/:id')
  @Roles('OWNER')
  ownerDetail(@ZodParam('id', idSchema) id: string, @CurrentUser() user: AuthUser) {
    return this.complaintsService.getDetail(id, user);
  }

  @Patch('owner/complaints/:id')
  @Roles('OWNER')
  ownerUpdate(
    @ZodParam('id', idSchema) id: string,
    @CurrentUser() user: AuthUser,
    @ZodBody(updateComplaintSchema) body: UpdateComplaintInput,
  ) {
    return this.complaintsService.manageUpdate(id, user, body);
  }

  @Get('admin/complaints')
  @Roles('ADMIN')
  adminList(
    @CurrentUser() user: AuthUser,
    @ZodQuery(adminComplaintsQuerySchema) query: AdminComplaintsQuery,
  ) {
    return this.complaintsService.manageList(user, query);
  }

  @Get('admin/complaints/venues')
  @Roles('ADMIN')
  adminVenueOptions(@CurrentUser() user: AuthUser) {
    return this.complaintsService.venueOptions(user);
  }

  @Get('admin/complaints/:id')
  @Roles('ADMIN')
  adminDetail(@ZodParam('id', idSchema) id: string, @CurrentUser() user: AuthUser) {
    return this.complaintsService.getDetail(id, user);
  }

  @Patch('admin/complaints/:id')
  @Roles('ADMIN')
  adminUpdate(
    @ZodParam('id', idSchema) id: string,
    @CurrentUser() user: AuthUser,
    @ZodBody(updateComplaintSchema) body: UpdateComplaintInput,
  ) {
    return this.complaintsService.manageUpdate(id, user, body);
  }
}
