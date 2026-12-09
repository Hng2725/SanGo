import { BellOutlined } from '@ant-design/icons';
import { Badge, Button, Empty, Popover, Space } from 'antd';
import { Link } from 'react-router';
import {
  useGetComplaintNotificationsQuery,
  useMarkComplaintNotificationsReadMutation,
} from '../api/complaintsApi';

export function ComplaintNotifications({ role }: { role: 'owner' | 'customer' }) {
  const notifications = useGetComplaintNotificationsQuery(undefined, { pollingInterval: 60000 });
  const [markRead, state] = useMarkComplaintNotificationsReadMutation();
  return (
    <Popover
      trigger="click"
      title="Thông báo khiếu nại"
      content={
        <div style={{ maxWidth: 300, maxHeight: 360, overflowY: 'auto' }}>
          {notifications.isError ? (
            <span>Không tải được thông báo</span>
          ) : !notifications.data?.items.length ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có thông báo" />
          ) : (
            <Space direction="vertical">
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
                Đánh dấu đã đọc
              </Button>
            </Space>
          )}
        </div>
      }
    >
      <Badge count={notifications.data?.unread ?? 0} size="small">
        <Button aria-label="Thông báo khiếu nại" icon={<BellOutlined />} />
      </Badge>
    </Popover>
  );
}
