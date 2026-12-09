import type {
  AdminComplaintsQuery,
  UpdateComplaintInput,
  ComplaintDto,
  ComplaintDetailDto,
  ComplaintNotificationDto,
  ComplaintVenueOptionDto,
  CreateComplaintInput,
  MyComplaintsQuery,
  Paginated,
  UploadedComplaintAttachmentDto,
  AppealComplaintInput,
  SupplementComplaintInput,
} from '@sango/shared';
import { baseApi } from '@/common/api/baseApi';

type Manager = 'admin' | 'owner';
function queryString(query: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== '') params.set(key, String(value));
  });
  return params.toString();
}
export const complaintsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getMyComplaints: build.query<Paginated<ComplaintDto>, MyComplaintsQuery>({
      query: (query) => `/me/complaints?${queryString(query)}`,
      providesTags: ['Complaint'],
    }),
    createComplaint: build.mutation<ComplaintDto, CreateComplaintInput>({
      query: (body) => ({ url: '/complaints', method: 'POST', body }),
      invalidatesTags: ['Complaint', 'AdminStats', 'Booking'],
    }),
    uploadComplaintAttachment: build.mutation<UploadedComplaintAttachmentDto, File>({
      query: (file) => {
        const body = new FormData();
        body.append('file', file);
        return { url: '/complaints/attachments', method: 'POST', body };
      },
    }),
    removeComplaintAttachment: build.mutation<{ success: boolean }, string>({
      query: (url) => ({ url: url.replace(/^\/api\//, ''), method: 'DELETE' }),
    }),
    getComplaintAttachment: build.query<string, string>({
      query: (url) => ({
        url: url.replace(/^\/api\//, ''),
        responseHandler: async (response) => {
          if (!response.ok) throw new Error('Không tải được minh chứng');
          return URL.createObjectURL(await response.blob());
        },
      }),
      async onCacheEntryAdded(_url, { cacheDataLoaded, cacheEntryRemoved }) {
        try {
          const { data } = await cacheDataLoaded;
          await cacheEntryRemoved;
          URL.revokeObjectURL(data);
        } catch {
          /* Yêu cầu đã kết thúc trước khi tải xong. */
        }
      },
    }),
    getComplaintNotifications: build.query<
      { items: ComplaintNotificationDto[]; unread: number },
      void
    >({ query: () => '/complaints/notifications', providesTags: ['Complaint'] }),
    markComplaintNotificationsRead: build.mutation<{ success: boolean }, void>({
      query: () => ({ url: '/complaints/notifications/read', method: 'PATCH' }),
      invalidatesTags: ['Complaint'],
    }),
    getAdminComplaints: build.query<Paginated<ComplaintDto>, AdminComplaintsQuery>({
      query: (query) => `/admin/complaints?${queryString(query)}`,
      providesTags: ['Complaint'],
    }),
    getManagedComplaints: build.query<
      Paginated<ComplaintDto>,
      { role: Manager; query: AdminComplaintsQuery }
    >({
      query: ({ role, query }) => `/${role}/complaints?${queryString(query)}`,
      providesTags: ['Complaint'],
    }),
    getComplaintVenueOptions: build.query<ComplaintVenueOptionDto[], void>({
      query: () => '/admin/complaints/venues',
    }),
    getComplaint: build.query<ComplaintDetailDto, { id: string; role?: Manager }>({
      query: ({ id, role }) => (role ? `/${role}/complaints/${id}` : `/complaints/${id}`),
      providesTags: ['Complaint'],
    }),
    updateComplaint: build.mutation<
      ComplaintDetailDto,
      { id: string; input: UpdateComplaintInput; role?: Manager }
    >({
      query: ({ id, input, role = 'admin' }) => ({
        url: `/${role}/complaints/${id}`,
        method: 'PATCH',
        body: input,
      }),
      invalidatesTags: ['Complaint', 'AdminStats', 'Booking'],
    }),
    appealComplaint: build.mutation<
      ComplaintDetailDto,
      { id: string; input: AppealComplaintInput }
    >({
      query: ({ id, input }) => ({ url: `/complaints/${id}/appeal`, method: 'POST', body: input }),
      invalidatesTags: ['Complaint', 'Booking'],
    }),
    supplementComplaint: build.mutation<
      ComplaintDetailDto,
      { id: string; input: SupplementComplaintInput }
    >({
      query: ({ id, input }) => ({
        url: `/complaints/${id}/supplement`,
        method: 'POST',
        body: input,
      }),
      invalidatesTags: ['Complaint', 'Booking'],
    }),
  }),
});
export const {
  useGetMyComplaintsQuery,
  useCreateComplaintMutation,
  useUploadComplaintAttachmentMutation,
  useRemoveComplaintAttachmentMutation,
  useGetComplaintAttachmentQuery,
  useGetComplaintNotificationsQuery,
  useMarkComplaintNotificationsReadMutation,
  useGetAdminComplaintsQuery,
  useGetManagedComplaintsQuery,
  useGetComplaintVenueOptionsQuery,
  useGetComplaintQuery,
  useUpdateComplaintMutation,
  useAppealComplaintMutation,
  useSupplementComplaintMutation,
} = complaintsApi;
