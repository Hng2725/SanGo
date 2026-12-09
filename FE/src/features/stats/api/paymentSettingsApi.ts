import type {
  BankHubLinkDto,
  BankHubStatusDto,
  OwnerPaymentSettingsDto,
  OwnerPaymentSettingsInput,
} from '@sango/shared';
import { baseApi } from '@/common/api/baseApi';

interface UpdatePaymentSettingsArgs {
  ownerId: string;
  input: OwnerPaymentSettingsInput;
}

const bankHubPath = '/owner/stats/bank-hub';

export const paymentSettingsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getOwnerPaymentSettings: build.query<OwnerPaymentSettingsDto | null, string>({
      query: () => '/owner/stats/payment-settings',
      keepUnusedDataFor: 0,
    }),
    updateOwnerPaymentSettings: build.mutation<OwnerPaymentSettingsDto, UpdatePaymentSettingsArgs>({
      query: ({ input }) => ({ url: '/owner/stats/payment-settings', method: 'PUT', body: input }),
      async onQueryStarted({ ownerId }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            paymentSettingsApi.util.updateQueryData('getOwnerPaymentSettings', ownerId, () => data),
          );
          void dispatch(
            paymentSettingsApi.endpoints.getBankHubStatus.initiate(ownerId, {
              subscribe: false,
              forceRefetch: true,
            }),
          );
        } catch {
          // Keep the last saved settings if the request fails.
        }
      },
    }),
    getBankHubStatus: build.query<BankHubStatusDto, string>({
      query: () => bankHubPath,
      keepUnusedDataFor: 0,
    }),
    startBankHubLink: build.mutation<BankHubLinkDto, 'link' | 'unlink'>({
      query: (action) => ({ url: `${bankHubPath}/${action}`, method: 'POST' }),
    }),
    refreshBankHubStatus: build.mutation<BankHubStatusDto, string>({
      query: () => ({ url: `${bankHubPath}/refresh`, method: 'POST' }),
      async onQueryStarted(ownerId, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            paymentSettingsApi.util.updateQueryData('getBankHubStatus', ownerId, () => data),
          );
        } catch {
          // Keep the last confirmed status if SePay is unavailable.
        }
      },
    }),
  }),
});

export const {
  useGetOwnerPaymentSettingsQuery,
  useUpdateOwnerPaymentSettingsMutation,
  useGetBankHubStatusQuery,
  useStartBankHubLinkMutation,
  useRefreshBankHubStatusMutation,
} = paymentSettingsApi;
