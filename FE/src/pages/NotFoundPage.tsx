import { Button } from 'antd';
import { Link } from 'react-router';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { ErrorState } from '@/components/feedback/ErrorState';

export default function NotFoundPage() {
  const { tx } = useLanguage();
  useDocumentTitle(tx('Không tìm thấy trang', 'Page not found'));
  return (
    <ErrorState
      title={tx('Không tìm thấy trang', 'Page not found')}
      description={tx(
        'Đường dẫn có thể đã đổi hoặc không còn tồn tại.',
        'The link may have changed or no longer exists.',
      )}
      actions={
        <>
          <Link to="/" viewTransition>
            <Button type="primary">{tx('Về trang chủ', 'Back to home')}</Button>
          </Link>
          <Link to="/venues" viewTransition>
            <Button>{tx('Tìm sân', 'Find courts')}</Button>
          </Link>
        </>
      }
    />
  );
}
