import { useEffect, type ReactNode } from 'react';
import { Provider } from 'react-redux';
import { App as AntApp, ConfigProvider } from 'antd';
import viVN from 'antd/locale/vi_VN';
import enUS from 'antd/locale/en_US';
import { store } from './store';
import { useAppDispatch, useAppSelector } from './hooks';
import { SESSION_EXPIRED_EVENT, type SessionExpiredDetail } from '@/common/api/baseApi';
import { ThemeProvider, useTheme } from '@/common/contexts/ThemeContext';
import { LanguageProvider, useLanguage } from '@/common/contexts/LanguageContext';
import { getAntdTheme } from '@/common/theme/antdTheme';
import { OfflineBanner } from '@/components/feedback/OfflineBanner';
import {
  bootstrapAuth,
  selectCurrentUser,
  sessionSyncRequested,
} from '@/features/auth/model/authSlice';
import { useMediaQuery } from '@/common/hooks/useMediaQuery';

function RuntimeEffects() {
  const { message } = AntApp.useApp();
  const { tx } = useLanguage();
  const dispatch = useAppDispatch();
  const user = useAppSelector(selectCurrentUser);
  const accessToken = useAppSelector((state) => state.auth.accessToken);

  useEffect(() => {
    const notifySessionEnded = (event: Event) => {
      const detail = (event as CustomEvent<SessionExpiredDetail | undefined>).detail;
      const content =
        detail?.reason === 'ACCOUNT_LOCKED'
          ? tx(
              'Tài khoản của bạn đã bị khóa. Bạn đã được đăng xuất.',
              'Your account has been locked. You have been signed out.',
            )
          : tx(
              'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
              'Your session has expired. Please sign in again.',
            );
      message.warning({ key: 'sango-session-expired', content });
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, notifySessionEnded);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, notifySessionEnded);
  }, [message, tx]);

  useEffect(() => {
    const retryBootstrapOnReconnect = () => {
      if (!user && accessToken) {
        dispatch(sessionSyncRequested());
        void dispatch(bootstrapAuth());
      }
    };
    window.addEventListener('online', retryBootstrapOnReconnect);
    return () => window.removeEventListener('online', retryBootstrapOnReconnect);
  }, [accessToken, dispatch, user]);

  return <OfflineBanner />;
}

function Inner({ children }: { children: ReactNode }) {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const { mode } = useTheme();
  const { language } = useLanguage();
  const dispatch = useAppDispatch();
  useEffect(() => {
    void dispatch(bootstrapAuth());
  }, [dispatch]);
  return (
    <ConfigProvider
      locale={language === 'vi' ? viVN : enUS}
      wave={{ disabled: true }}
      theme={getAntdTheme(mode, reducedMotion)}
    >
      <AntApp>
        <RuntimeEffects />
        {children}
      </AntApp>
    </ConfigProvider>
  );
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <Provider store={store}>
      <ThemeProvider>
        <LanguageProvider>
          <Inner>{children}</Inner>
        </LanguageProvider>
      </ThemeProvider>
    </Provider>
  );
}
