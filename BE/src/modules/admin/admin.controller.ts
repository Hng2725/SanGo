import { Controller, Get, Patch } from '@nestjs/common';
import type { AuthUser } from '@sango/shared';
import { idSchema, paginationQuerySchema } from '@sango/shared';
import { z } from 'zod';
import { CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { ZodBody, ZodParam, ZodQuery } from '../../common/decorators/zod.decorators';
import { AdminUsersService, type AuditLogQuery } from './admin-users.service';

const auditLogQuerySchema = paginationQuerySchema.extend({
  targetType: z.string().trim().min(1).max(50).optional(),
  targetId: z.string().trim().min(1).max(100).optional(),
  action: z.string().trim().min(1).max(100).optional(),
});

const hideVenueSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

@Controller('admin')
@Roles('ADMIN')
export class AdminController {
  constructor(private readonly service: AdminUsersService) {}

  @Get('audit-logs')
  listAuditLogs(
    @CurrentUser() actor: AuthUser,
    @ZodQuery(auditLogQuerySchema) query: AuditLogQuery,
  ) {
    return this.service.listAuditLogs(actor, query);
  }

  @Patch('venues/:id/hide')
  hideVenue(
    @CurrentUser() actor: AuthUser,
    @ZodParam('id', idSchema) venueId: string,
    @ZodBody(hideVenueSchema) input: { reason?: string },
  ) {
    return this.service.hideVenue(actor, venueId, input.reason);
  }

  @Patch('venues/:id/reopen')
  reopenVenue(@CurrentUser() actor: AuthUser, @ZodParam('id', idSchema) venueId: string) {
    return this.service.reopenVenue(actor, venueId);
  }
}
