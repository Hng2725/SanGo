import { BellOutlined } from '@ant-design/icons';
import { Badge, Button, Empty, Popover, Space } from 'antd';
import { Link } from 'react-router';
import { useLanguage } from '@/common/contexts/LanguageContext';
import {
  useGetComplaintNotificationsQuery,
  useMarkComplaintNotificationsReadMutation,
} from '../api/complaintsApi';

export function ComplaintNotifications({ role }: { role: 'owner' | 'customer' }) {
  const { tx } = useLanguage();
  const notifications = useGetComplaintNotificationsQuery(undefined, { pollingInterval: 60000 });
  const [markRead, state] = useMarkComplaintNotificationsReadMutation();
  const title = tx('Thông báo khiếu nại', 'Complaint notifications');
  return (
    <Popover
      trigger="click"
      title={title}
      content={
        <div style={{ maxWidth: 300, maxHeight: 360, overflowY: 'auto' }}>
          {notifications.isError ? (
            <span>{tx('Không tải được thông báo', 'Could not load notifications')}</span>
          ) : !notifications.data?.items.length ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={tx('Chưa có thông báo', 'No notifications yet')}
            />
          ) : (
            <Space orientation="vertical">
              {notifications.data.items.map((item) => (
                <Link
                  key={item.id}
                  to={role === 'owner' ? `/owner/complaints/${item.complaintId}` : '/me/complaints'}
                >
                  {item.readAt ? '' : '● '}
                  {item.message}
                </Link>
              ))}
              <Button size="small" loading={state.isLoading} onClick={() => void markRead()}>
                {tx('Đánh dấu đã đọc', 'Mark as read')}
              </Button>
            </Space>
          )}
        </div>
      }
    >
      <Badge count={notifications.data?.unread ?? 0} size="small">
        <Button aria-label={title} icon={<BellOutlined />} />
      </Badge>
    </Popover>
  );
}
