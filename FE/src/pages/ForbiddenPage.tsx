import { Button } from 'antd';
import { Link } from 'react-router';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useSignOut } from '@/features/auth/hooks/useSignOut';

export default function ForbiddenPage() {
  useDocumentTitle('Không có quyền');
  const switchAccount = useSignOut('/login');
  return (
    <ErrorState
      title="Bạn không có quyền xem trang này"
      description="Trang này dành cho vai trò khác. Đăng nhập bằng tài khoản phù hợp để tiếp tục."
      actions={
        <>
          <Link to="/" viewTransition>
            <Button type="primary">Về trang chủ</Button>
          </Link>
          <Button onClick={switchAccount}>Đăng nhập tài khoản khác</Button>
        </>
      }
    />
  );
}
