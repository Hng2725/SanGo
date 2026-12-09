import { useEffect, useState } from 'react';
import { Alert } from 'antd';
import { useLanguage } from '@/common/contexts/LanguageContext';

export function OfflineBanner() {
  const { tx } = useLanguage();
  const [isOffline, setIsOffline] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false,
  );

  useEffect(() => {
    const markOnline = () => setIsOffline(false);
    const markOffline = () => setIsOffline(true);
    window.addEventListener('online', markOnline);
    window.addEventListener('offline', markOffline);
    return () => {
      window.removeEventListener('online', markOnline);
      window.removeEventListener('offline', markOffline);
    };
  }, []);

  if (!isOffline) return null;

  return (
    <div role="status" aria-live="polite">
      <Alert
        type="warning"
        banner
        showIcon
        title={tx(
          'Bạn đang ngoại tuyến. Một số tính năng cần kết nối mạng sẽ tạm thời không hoạt động.',
          'You are offline. Some features requiring a network connection are temporarily unavailable.',
        )}
      />
    </div>
  );
}