import type { PaymentStatusDto } from '@sango/shared';
import { baseApi } from '@/common/api/baseApi';

export const paymentApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getPaymentStatus: build.query<PaymentStatusDto, string>({
      query: (code) => ({ url: `/payments/${code}`, cache: 'no-store' }),
    }),
  }),
});

export const { useGetPaymentStatusQuery } = paymentApi;
