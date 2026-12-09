import { Button } from 'antd';
import { Link, useNavigate } from 'react-router';
import { useAppDispatch } from '@/app/hooks';
import { baseApi } from '@/common/api/baseApi';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { ErrorState } from '@/components/feedback/ErrorState';
import { loggedOut } from '@/features/auth/model/authSlice';

export default function ForbiddenPage() {
  const { tx } = useLanguage();
  useDocumentTitle(tx('Không có quyền', 'Access denied'));
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const switchAccount = () => {
    dispatch(loggedOut());
    dispatch(baseApi.util.resetApiState());
    navigate('/login', { viewTransition: true });
  };
  return (
    <ErrorState
      title={tx('Bạn không có quyền xem trang này', 'You do not have permission to view this page')}
      description={tx(
        'Trang này dành cho vai trò khác. Đăng nhập bằng tài khoản phù hợp để tiếp tục.',
        'This page is intended for another role. Sign in with an authorized account to continue.',
      )}
      actions={
        <>
          <Link to="/" viewTransition>
            <Button type="primary">{tx('Về trang chủ', 'Back to home')}</Button>
          </Link>
          <Button onClick={switchAccount}>
            {tx('Đăng nhập tài khoản khác', 'Sign in with another account')}
          </Button>
        </>
      }
    />
  );
}
