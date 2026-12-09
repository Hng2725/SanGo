import { Alert, App, Button, Grid, Steps } from 'antd';
import { ClockCircleOutlined, CloseCircleOutlined } from '@ant-design/icons';
import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { useMeQuery } from '../api/authApi';
import { useSignOut } from '../hooks/useSignOut';
import { selectCurrentUser, userUpdated } from '../model/authSlice';

export default function OwnerPendingPage() {
  const { tx } = useLanguage();
  useDocumentTitle(tx('Chờ duyệt', 'Pending approval'));
  const screens = Grid.useBreakpoint();
  const user = useAppSelector(selectCurrentUser);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const logout = useSignOut();
  const { message } = App.useApp();
  const { refetch, isFetching } = useMeQuery(undefined, { refetchOnMountOrArgChange: true });
  const rejected = user?.ownerStatus === 'REJECTED';
  useEffect(() => {
    if (user?.ownerStatus === 'APPROVED') {
      navigate('/owner', { replace: true, viewTransition: true });
    }
  }, [user?.ownerStatus, navigate]);

  const check = async () => {
    try {
      const current = await refetch().unwrap();
      if (current) {
        dispatch(userUpdated(current));
        if (current.ownerStatus === 'APPROVED') {
          message.success(tx('Tài khoản đã được duyệt', 'Account approved'));
        } else if (current.ownerStatus === 'REJECTED') {
          message.error(
            current.ownerNote
              ? tx(
                  `Hồ sơ chủ sân đã bị từ chối: ${current.ownerNote}`,
                  `Venue owner application rejected: ${current.ownerNote}`,
                )
              : tx(
                  'Hồ sơ chủ sân đã bị từ chối.',
                  'Your venue owner application was rejected.',
                ),
          );
        } else {
          message.info(tx('Hồ sơ vẫn đang chờ duyệt', 'Your application is still pending review'));
        }
      }
    } catch {
      message.error(tx('Không kiểm tra được trạng thái', 'Unable to check status'));
    }
  };
  return (
    <div className="pending-page">
      <div
        className={`pending-symbol ${rejected ? 'pending-symbol-rejected' : ''}`}
        aria-hidden="true"
      >
        {rejected ? <CloseCircleOutlined /> : <ClockCircleOutlined />}
      </div>
      <h1>
        {rejected
          ? tx('Hồ sơ chủ sân chưa được duyệt', 'Venue owner application was not approved')
          : tx('Tài khoản chủ sân đang chờ duyệt', 'Venue owner account pending approval')}
      </h1>
      <p>
        {rejected
          ? tx(
              'Bạn có thể đăng ký tài khoản khác bằng email khác để đặt sân.',
              'You can register a different account with another email to book courts.',
            )
          : tx(
              `Quản trị viên sẽ xem xét hồ sơ của bạn. Kết quả được gửi tới ${user?.email ?? 'email của bạn'}.`,
              `An administrator will review your application. The result will be sent to ${user?.email ?? 'your email'}.`,
            )}
      </p>
      {rejected && (
        <Alert
          type="error"
          showIcon
          title={user?.ownerNote ?? tx('Hồ sơ chưa được duyệt', 'Application was not approved')}
        />
      )}
      <Steps
        className="pending-steps"
        current={1}
        status={rejected ? 'error' : 'process'}
        size="small"
        orientation={screens.sm ? 'horizontal' : 'vertical'}
        items={[
          { title: tx('Tạo tài khoản', 'Create account') },
          { title: tx('Quản trị viên duyệt', 'Admin review') },
          { title: tx('Đăng cụm sân đầu tiên', 'List your first venue') },
        ]}
      />
      <div className="pending-actions">
        <Button type="primary" loading={isFetching} onClick={check}>
          {tx('Kiểm tra lại', 'Check again')}
        </Button>
        <Button className="logout-action" onClick={logout}>
          {tx('Đăng xuất', 'Sign out')}
        </Button>
      </div>
    </div>
  );
}
