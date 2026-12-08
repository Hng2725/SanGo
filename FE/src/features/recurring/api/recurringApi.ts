import type {
  CancelRecurringResultDto,
  CreateRecurringInput,
  CreateRecurringResultDto,
  RecurringPaymentDto,
  RecurringPaymentInput,
  RecurringPreviewDto,
  RecurringPreviewInput,
  RecurringSeriesDto,
} from '@sango/shared';
import { baseApi } from '@/common/api/baseApi';

export const recurringApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    previewRecurring: build.mutation<RecurringPreviewDto, RecurringPreviewInput>({ query: (body) => ({ url: '/recurring/preview', method: 'POST', body }) }),
    getRecurringPayment: build.mutation<RecurringPaymentDto, RecurringPaymentInput>({
      query: (body) => ({ url: '/recurring/payment', method: 'POST', body, cache: 'no-store' }),
    }),
    createRecurring: build.mutation<CreateRecurringResultDto, CreateRecurringInput>({ query: (body) => ({ url: '/recurring', method: 'POST', body }), invalidatesTags: ['Recurring', 'Booking', 'Availability', 'Stats', 'AdminStats'] }),
    getMyRecurring: build.query<RecurringSeriesDto[], void>({ query: () => '/me/recurring', providesTags: ['Recurring'] }),
    cancelRecurring: build.mutation<CancelRecurringResultDto, string>({ query: (id) => ({ url: `/me/recurring/${id}/cancel`, method: 'PATCH' }), invalidatesTags: ['Recurring', 'Booking', 'Availability', 'Stats', 'AdminStats'] }),
  }),
});

export const {
  usePreviewRecurringMutation,
  useGetRecurringPaymentMutation,
  useCreateRecurringMutation,
  useGetMyRecurringQuery,
  useCancelRecurringMutation,
} = recurringApi;
