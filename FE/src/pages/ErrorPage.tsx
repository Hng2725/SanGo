import { Button, Collapse } from 'antd';
import { isRouteErrorResponse, useNavigate, useRouteError } from 'react-router';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { ErrorState } from '@/components/feedback/ErrorState';

export default function ErrorPage() {
  const { tx } = useLanguage();
  useDocumentTitle(tx('Lỗi tải trang', 'Page error'));
  const navigate = useNavigate();
  const error = useRouteError();
  const missing = isRouteErrorResponse(error) && error.status === 404;
  return (
    <ErrorState
      variant={missing ? 'out' : 'pitch'}
      title={
        missing
          ? tx('Không tìm thấy trang', 'Page not found')
          : tx('Không tải được trang này', 'Unable to load this page')
      }
      description={
        missing
          ? tx(
              'Đường dẫn có thể đã đổi hoặc không còn tồn tại.',
              'The link may have changed or no longer exists.',
            )
          : tx(
              'Thử tải lại trang. Nếu lỗi lặp lại, báo cho quản trị viên kèm thời điểm xảy ra lỗi.',
              'Try reloading the page. If the issue persists, contact the administrator with the time of the error.',
            )
      }
      actions={
        <>
          <Button type="primary" onClick={() => window.location.reload()}>
            {tx('Tải lại trang', 'Reload page')}
          </Button>
          <Button onClick={() => navigate('/', { viewTransition: true })}>
            {tx('Về trang chủ', 'Back to home')}
          </Button>
        </>
      }
      details={
        import.meta.env.DEV ? (
          <Collapse
            ghost
            className="error-state-details"
            items={[
              {
                key: 'details',
                label: tx('Chi tiết lỗi', 'Error details'),
                children: <pre>{error instanceof Error ? error.stack : String(error)}</pre>,
              },
            ]}
          />
        ) : undefined
      }
    />
  );
}
