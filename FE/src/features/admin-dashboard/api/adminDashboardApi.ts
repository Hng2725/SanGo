import type { AdminOverviewDto, Paginated } from '@sango/shared';
import { baseApi } from '@/common/api/baseApi';

export interface AuditLogQuery {
  page?: number;
  pageSize?: number;
  targetType?: string;
  targetId?: string;
  action?: string;
}

export interface AuditLogActorDto {
  id: string;
  fullName: string;
  email: string;
}

export interface AuditLogItemDto {
  id: string;
  actorId: string;
  actor: AuditLogActorDto | null;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export const adminDashboardApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    overview: build.query<AdminOverviewDto, void>({
      query: () => '/admin/stats/overview',
      providesTags: ['AdminStats'],
    }),
    getAuditLogs: build.query<Paginated<AuditLogItemDto>, AuditLogQuery>({
      query: (params) => ({ url: '/admin/audit-logs', params }),
      providesTags: ['AdminStats', 'User'],
    }),
  }),
});

export const { useOverviewQuery, useGetAuditLogsQuery } = adminDashboardApi;
