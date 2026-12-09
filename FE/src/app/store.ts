import { combineReducers, configureStore, createListenerMiddleware } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query';
import { baseApi } from '@/common/api/baseApi';
import authReducer, {
  bootstrapAuth,
  credentialsReceived,
  loggedOut,
  sessionSyncRequested,
} from '@/features/auth/model/authSlice';
import bookingDraftReducer, { draftCleared } from '@/features/booking/model/bookingDraftSlice';

const SESSION_KEY = 'sango.bookingDraft';
const TOKEN_STORAGE_KEY = 'sango.token';

const rootReducer = combineReducers({
  auth: authReducer,
  bookingDraft: bookingDraftReducer,
  [baseApi.reducerPath]: baseApi.reducer,
});
export type RootState = ReturnType<typeof rootReducer>;

export function makeStore(preloadedState?: Partial<RootState>) {
  const authListener = createListenerMiddleware<RootState>();
  authListener.startListening({
    actionCreator: credentialsReceived,
    effect: (action, api) => {
      localStorage.setItem(TOKEN_STORAGE_KEY, action.payload.accessToken);
      if (api.getOriginalState().auth.user?.id !== action.payload.user.id) {
        api.dispatch(baseApi.util.resetApiState());
        // Keep a guest's selected slots through login, but never another user's hold.
        if (api.getOriginalState().auth.user || api.getState().bookingDraft.holdId) {
          api.dispatch(draftCleared());
        }
      }
    },
  });
  authListener.startListening({
    actionCreator: loggedOut,
    effect: (_, api) => {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      api.dispatch(baseApi.util.resetApiState());
      api.dispatch(draftCleared());
    },
  });
  const store = configureStore({
    reducer: rootReducer,
    middleware: (getDefault) =>
      getDefault().prepend(authListener.middleware).concat(baseApi.middleware),
    preloadedState: preloadedState as RootState | undefined,
  });

  // Persist bookingDraft to sessionStorage on every state change
  store.subscribe(() => {
    const draft = store.getState().bookingDraft;
    try {
      if (draft.slots.length === 0 && !draft.holdId) {
        sessionStorage.removeItem(SESSION_KEY);
      } else {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(draft));
      }
    } catch {
      // ignore storage errors
    }
  });

  // Clear sessionStorage on draftCleared
  authListener.startListening({
    actionCreator: draftCleared,
    effect: () => {
      try {
        sessionStorage.removeItem(SESSION_KEY);
      } catch {
        /* ignore */
      }
    },
  });

  return store;
}

export type AppStore = ReturnType<typeof makeStore>;

export function attachCrossTabAuthSync(targetStore: AppStore): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const syncAuthAcrossTabs = (event: StorageEvent) => {
    if (event.key !== null && event.key !== TOKEN_STORAGE_KEY) return;
    const { accessToken, status } = targetStore.getState().auth;
    if (!event.newValue) {
      if (accessToken !== null || status === 'authenticated') {
        targetStore.dispatch(loggedOut());
      }
      return;
    }
    if (event.newValue !== accessToken) {
      targetStore.dispatch(baseApi.util.resetApiState());
      targetStore.dispatch(draftCleared());
      targetStore.dispatch(sessionSyncRequested());
      void targetStore.dispatch(bootstrapAuth());
    }
  };
  window.addEventListener('storage', syncAuthAcrossTabs);
  return () => window.removeEventListener('storage', syncAuthAcrossTabs);
}

export const store = makeStore();
if (typeof window !== 'undefined') {
  setupListeners(store.dispatch);
  attachCrossTabAuthSync(store);
}
export type AppDispatch = typeof store.dispatch;
