import { Alert, Card, Empty, Pagination, Skeleton, Space, Tag, Typography } from 'antd';
import { Link, useSearchParams } from 'react-router';
import type { ComplaintStatus } from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { PageHeader } from '@/components/layout/PageHeader';
import { useGetMyComplaintsQuery } from '../api/complaintsApi';

const statusLabels: Record<ComplaintStatus, string> = {
  OPEN: 'Mới gửi',
  IN_PROGRESS: 'Đang xử lý',
  WAITING_CUSTOMER: 'Chờ khách bổ sung',
  RESOLVED: 'Đã giải quyết',
  REJECTED: 'Từ chối',
};

export default function MyComplaintsPage() {
  const { tx } = useLanguage();
  useDocumentTitle(tx('Khiếu nại của tôi', 'My complaints'));
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('page') ?? '1');
  const result = useGetMyComplaintsQuery({
    page: Number.isFinite(page) && page > 0 ? page : 1,
    pageSize: 10,
  });
  return (
    <>
      <PageHeader
        title="Khiếu nại của tôi"
        description="Theo dõi phản hồi từ chủ sân và quản trị viên."
      />
      {result.isLoading && <Skeleton active />}
      {result.isError && <Alert type="error" message={getErrorMessage(result.error)} />}
      {result.data?.items.length === 0 && <Empty description="Bạn chưa có khiếu nại." />}
      {result.data && result.data.items.length > 0 && (
        <Space direction="vertical" style={{ width: '100%' }}>
          {result.data.items.map((complaint) => (
            <Card
              key={complaint.id}
              title={`${complaint.code} · ${complaint.title || 'Khiếu nại đặt sân'}`}
              extra={<Tag>{statusLabels[complaint.status]}</Tag>}
            >
              <Typography.Paragraph>{complaint.content}</Typography.Paragraph>
              <Typography.Text type="secondary">{complaint.venue.name}</Typography.Text>
              {complaint.bookingId && (
                <p>
                  <Link to={`/me/bookings/${complaint.bookingId}`}>
                    Xem đơn liên quan và phản hồi
                  </Link>
                </p>
              )}
              {complaint.adminResponse && (
                <Alert
                  type="info"
                  title="Phản hồi mới nhất"
                  description={complaint.adminResponse}
                  style={{ marginTop: 12 }}
                />
              )}
            </Card>
          ))}
          <Pagination
            current={result.data.page}
            pageSize={result.data.pageSize}
            total={result.data.total}
            onChange={(value) => setParams({ page: String(value) })}
          />
        </Space>
      )}
    </>
  );
}

