import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from 'antd';
import { ErrorState } from '@/components/feedback/ErrorState';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

function readPreferredLanguage(): 'vi' | 'en' {
  try {
    if (typeof document !== 'undefined' && document.documentElement.lang === 'en') {
      return 'en';
    }
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('sango.language') : null;
    if (stored === '"en"' || stored === 'en') {
      return 'en';
    }
  } catch {
    // Ignore storage access errors in restricted environments.
  }
  return 'vi';
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error('Unhandled render error:', error, info.componentStack);
    }
  }

  private reloadApplication = () => {
    window.location.reload();
  };

  private navigateHome = () => {
    window.location.assign('/');
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }
    const isEnglish = readPreferredLanguage() === 'en';
    return (
      <ErrorState
        variant="pitch"
        title={isEnglish ? 'Something went wrong' : 'Đã xảy ra sự cố không mong muốn'}
        description={
          isEnglish
            ? 'An unexpected error interrupted this screen. Reload the page to continue.'
            : 'Một lỗi ngoài dự kiến vừa làm gián đoạn màn hình này. Hãy tải lại trang để tiếp tục.'
        }
        actions={
          <>
            <Button type="primary" onClick={this.reloadApplication}>
              {isEnglish ? 'Reload page' : 'Tải lại trang'}
            </Button>
            <Button onClick={this.navigateHome}>
              {isEnglish ? 'Back to home' : 'Về trang chủ'}
            </Button>
          </>
        }
      />
    );
  }
}