import { Button } from 'antd';
import { useNavigate } from 'react-router';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { ErrorState } from '@/components/feedback/ErrorState';

export default function NotFoundPage() {
  const { tx } = useLanguage();
  useDocumentTitle(tx('Không tìm thấy trang', 'Page not found'));
  const navigate = useNavigate();
  return (
    <ErrorState
      title={tx('Không tìm thấy trang', 'Page not found')}
      description={tx(
        'Đường dẫn có thể đã đổi hoặc không còn tồn tại.',
        'The link may have changed or no longer exists.',
      )}
      actions={
        <>
          <Button type="primary" onClick={() => navigate('/', { viewTransition: true })}>
            {tx('Về trang chủ', 'Back to home')}
          </Button>
          <Button onClick={() => navigate('/venues', { viewTransition: true })}>
            {tx('Tìm sân', 'Find courts')}
          </Button>
        </>
      }
    />
  );
}
