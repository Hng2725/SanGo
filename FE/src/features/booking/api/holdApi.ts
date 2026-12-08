import { baseApi } from '@/common/api/baseApi';
import type { CheckoutPaymentDto, CreateHoldInput, HoldDto } from '@sango/shared';

export const holdApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    createHold: build.mutation<HoldDto, CreateHoldInput>({
      query: (body) => ({
        url: '/holds',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Hold', 'Availability'],
    }),
    deleteHold: build.mutation<void, string>({
      query: (id) => ({
        url: `/holds/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Hold', 'Availability'],
    }),
    getHoldPayment: build.query<CheckoutPaymentDto, string>({
      query: (id) => ({ url: `/holds/${id}/payment`, cache: 'no-store' }),
      keepUnusedDataFor: 0,
    }),
  }),
});

export const { useCreateHoldMutation, useDeleteHoldMutation, useGetHoldPaymentQuery } = holdApi;
