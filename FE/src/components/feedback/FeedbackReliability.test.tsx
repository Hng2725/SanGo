import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/common/contexts/LanguageContext';
import { ErrorBoundary } from './ErrorBoundary';
import { OfflineBanner } from './OfflineBanner';

function CrashingChild(): never {
  throw new Error('Boom');
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ErrorBoundary', () => {
  it('renders a friendly fallback with a reload action when a child crashes', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <ErrorBoundary>
        <CrashingChild />
      </ErrorBoundary>,
    );
    expect(
      screen.getByRole('heading', { name: 'Đã xảy ra sự cố không mong muốn' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tải lại trang' })).toBeInTheDocument();
  });
});

describe('OfflineBanner', () => {
  it('shows when offline event fires and hides when online event fires', () => {
    render(
      <LanguageProvider>
        <OfflineBanner />
      </LanguageProvider>,
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByText(/Bạn đang ngoại tuyến/)).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});