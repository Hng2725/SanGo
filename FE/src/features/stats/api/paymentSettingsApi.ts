import type { OwnerPaymentSettingsDto, OwnerPaymentSettingsInput } from '@sango/shared';
import { baseApi } from '@/common/api/baseApi';

interface UpdatePaymentSettingsArgs {
  ownerId: string;
  input: OwnerPaymentSettingsInput;
  qrImage?: File;
}

export const paymentSettingsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getOwnerPaymentSettings: build.query<OwnerPaymentSettingsDto | null, string>({
      query: () => '/owner/stats/payment-settings',
      keepUnusedDataFor: 0,
    }),
    updateOwnerPaymentSettings: build.mutation<OwnerPaymentSettingsDto, UpdatePaymentSettingsArgs>({
      query: ({ input, qrImage }) => {
        const body = new FormData();
        body.append('accountNumber', input.accountNumber);
        body.append('bankName', input.bankName);
        if (input.qrAction) body.append('qrAction', input.qrAction);
        if (qrImage) body.append('qrImage', qrImage, qrImage.name);
        return { url: '/owner/stats/payment-settings', method: 'PUT', body };
      },
      async onQueryStarted({ ownerId }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            paymentSettingsApi.util.updateQueryData('getOwnerPaymentSettings', ownerId, () => data),
          );
        } catch {
          // Keep the last saved settings if the request fails.
        }
      },
    }),
  }),
});

export const { useGetOwnerPaymentSettingsQuery, useUpdateOwnerPaymentSettingsMutation } =
  paymentSettingsApi;
