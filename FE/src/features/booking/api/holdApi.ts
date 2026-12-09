import { baseApi } from '@/common/api/baseApi';
import type { CheckoutContactInput, CheckoutPaymentDto, CreateHoldInput, HoldDto } from '@sango/shared';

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
    getHoldPayment: build.query<CheckoutPaymentDto, { id: string; contact: CheckoutContactInput }>({
      query: ({ id, contact }) => ({
        url: `/holds/${id}/payment`, method: 'POST', body: contact, cache: 'no-store',
      }),
      keepUnusedDataFor: 0,
    }),
  }),
});

export const { useCreateHoldMutation, useDeleteHoldMutation, useGetHoldPaymentQuery } = holdApi;
