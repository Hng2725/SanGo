import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import { isApiErrorBody, isApiResponse, type ApiErrorBody, type ErrorCode } from '@sango/shared';
import type { RootState } from '@/app/store';

export const SESSION_EXPIRED_EVENT = 'sango:session-expired';
export interface SessionExpiredDetail {
  reason: 'ACCOUNT_LOCKED' | 'UNAUTHORIZED';
}

const rawQuery = fetchBaseQuery({
  baseUrl: new URL(import.meta.env.VITE_API_URL ?? '/api', window.location.origin).toString(),
  prepareHeaders: (headers, { getState }) => {
    const token = (getState() as RootState).auth.accessToken;
    if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
    return headers;
  },
});

const baseQuery: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError | { status: number; data: ApiErrorBody }
> = async (args, api, extra) => {
  const requestToken = (api.getState() as RootState).auth.accessToken;
  const result = await rawQuery(args, api, extra);
  if (result.error) {
    const locked = isApiErrorBody(result.error.data) && result.error.data.code === 'ACCOUNT_LOCKED';
    if (
      requestToken &&
      requestToken === (api.getState() as RootState).auth.accessToken &&
      api.endpoint !== 'login' &&
      api.endpoint !== 'register' &&
      api.endpoint !== 'logout' &&
      (result.error.status === 401 || locked)
    ) {
      api.dispatch({ type: 'auth/loggedOut' });
      if (typeof window !== 'undefined') {
        const detail: SessionExpiredDetail = {
          reason: locked ? 'ACCOUNT_LOCKED' : 'UNAUTHORIZED',
        };
        window.dispatchEvent(new CustomEvent<SessionExpiredDetail>(SESSION_EXPIRED_EVENT, { detail }));
      }
    }
    if (isApiErrorBody(result.error.data)) {
      return { error: { status: result.error.status as number, data: result.error.data } };
    }
    const numericStatus = typeof result.error.status === 'number' ? result.error.status : 0;
    const fallbackCode: ErrorCode =
      numericStatus === 401
        ? 'UNAUTHORIZED'
        : numericStatus === 429
          ? 'TOO_MANY_REQUESTS'
          : 'INTERNAL_ERROR';
    const fallbackMessage =
      numericStatus === 401
        ? 'Vui lòng đăng nhập để tiếp tục'
        : numericStatus === 429
          ? 'Quá nhiều yêu cầu. Vui lòng thử lại sau ít phút.'
          : 'Không kết nối được máy chủ';
    return {
      error: {
        status: numericStatus,
        data: {
          statusCode: numericStatus,
          error: numericStatus === 0 ? 'Network Error' : `HTTP ${numericStatus}`,
          code: fallbackCode,
          message: fallbackMessage,
          path: '',
          timestamp: new Date().toISOString(),
        },
      },
    };
  }
  return { data: isApiResponse<unknown>(result.data) ? result.data.data : result.data };
};

export const baseApi = createApi({
  reducerPath: 'api',
  baseQuery,
  tagTypes: [
    'Me',
    'User',
    'AdminStats',
    'Venue',
    'OwnerVenue',
    'Court',
    'Pricing',
    'Maintenance',
    'Location',
    'Availability',
    'Hold',
    'Booking',
    'Recurring',
    'Review',
    'Complaint',
    'Stats',
  ],
  endpoints: () => ({}),
});
