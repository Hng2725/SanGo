import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AuthResponse, UserDto } from '@sango/shared';
import { getErrorCode } from '@/common/api/errors';
import { authApi } from '../api/authApi';
import type { RootState } from '@/app/store';

interface AuthState {
  user: UserDto | null;
  accessToken: string | null;
  status: 'idle' | 'loading' | 'authenticated' | 'unauthenticated';
  signedOutManually?: boolean;
}

const initialState: AuthState = { user: null, accessToken: null, status: 'idle' };

function isAuthRejectionError(error: unknown): boolean {
  if (getErrorCode(error) === 'ACCOUNT_LOCKED') return true;
  if (typeof error === 'object' && error !== null && 'status' in error) {
    return error.status === 401;
  }
  return false;
}

export const bootstrapAuth = createAsyncThunk<
  AuthResponse | null,
  void,
  { state: { auth: AuthState }; rejectValue: 'rejected' | 'transient' }
>(
  'auth/bootstrap',
  async (_, { dispatch, rejectWithValue }) => {
    const accessToken = localStorage.getItem('sango.token');
    if (!accessToken) return null;
    dispatch(tokenRestored(accessToken));
    try {
      const user = await dispatch(
        authApi.endpoints.me.initiate(undefined, { forceRefetch: true, subscribe: false }),
      ).unwrap();
      return { user, accessToken };
    } catch (error) {
      if (isAuthRejectionError(error)) {
        dispatch(loggedOut());
        return rejectWithValue('rejected');
      }
      // Keep sango.token intact on transient network errors (FETCH_ERROR) or 5xx responses.
      return rejectWithValue('transient');
    }
  },
  { condition: (_, { getState }) => getState().auth.status === 'idle' },
);

const slice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    tokenRestored(state, action: PayloadAction<string>) {
      if (state.status === 'loading') state.accessToken = action.payload;
    },
    sessionSyncRequested(state) {
      state.user = null;
      state.accessToken = null;
      state.status = 'idle';
      delete state.signedOutManually;
    },
    credentialsReceived(state, action: PayloadAction<AuthResponse>) {
      state.user = action.payload.user;
      state.accessToken = action.payload.accessToken;
      state.status = 'authenticated';
      delete state.signedOutManually;
    },
    loggedOut(state, action: PayloadAction<'manual' | undefined>) {
      state.user = null;
      state.accessToken = null;
      state.status = 'unauthenticated';
      if (action.payload === 'manual') state.signedOutManually = true;
    },
    userUpdated(state, action: PayloadAction<UserDto>) {
      if (state.status === 'authenticated' && state.user?.id === action.payload.id) {
        state.user = action.payload;
      }
    },
  },
  extraReducers: (builder) =>
    builder
      .addCase(bootstrapAuth.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(bootstrapAuth.fulfilled, (state, action) => {
        // A late bootstrap response must not replace a newer login or logout.
        if (state.status !== 'loading') return;
        state.user = action.payload?.user ?? null;
        state.accessToken = action.payload?.accessToken ?? null;
        state.status = action.payload ? 'authenticated' : 'unauthenticated';
      })
      .addCase(bootstrapAuth.rejected, (state, action) => {
        if (state.status !== 'loading') return;
        if (action.payload === 'transient') {
          state.status = 'unauthenticated';
          return;
        }
        state.user = null;
        state.accessToken = null;
        state.status = 'unauthenticated';
      })
      .addMatcher(authApi.endpoints.me.matchFulfilled, (state, action) => {
        if (state.status === 'authenticated' && state.user?.id === action.payload.id) {
          state.user = action.payload;
        }
      }),
});

const { tokenRestored } = slice.actions;
export const { credentialsReceived, loggedOut, sessionSyncRequested, userUpdated } = slice.actions;
export const selectCurrentUser = (state: RootState) => state.auth.user;
export const selectIsAuthenticated = (state: RootState) => state.auth.status === 'authenticated';
export const selectAuthStatus = (state: RootState) => state.auth.status;
export const selectSignedOutManually = (state: RootState) => Boolean(state.auth.signedOutManually);
export default slice.reducer;
