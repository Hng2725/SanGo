import { Button } from 'antd';
import { useNavigate } from 'react-router';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useSignOut } from '@/features/auth/hooks/useSignOut';

export default function ForbiddenPage() {
  const { tx } = useLanguage();
  useDocumentTitle(tx('Không có quyền', 'Access denied'));
  const navigate = useNavigate();
  const switchAccount = useSignOut('/login');
  return (
    <ErrorState
      title={tx('Bạn không có quyền xem trang này', 'You do not have permission to view this page')}
      description={tx(
        'Trang này dành cho vai trò khác. Đăng nhập bằng tài khoản phù hợp để tiếp tục.',
        'This page is intended for another role. Sign in with an authorized account to continue.',
      )}
      actions={
        <>
          <Button type="primary" onClick={() => navigate('/', { viewTransition: true })}>
            {tx('Về trang chủ', 'Back to home')}
          </Button>
          <Button onClick={switchAccount}>
            {tx('Đăng nhập tài khoản khác', 'Sign in with another account')}
          </Button>
        </>
      }
    />
  );
}
