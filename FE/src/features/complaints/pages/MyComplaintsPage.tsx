import { Alert, Card, Empty, Pagination, Skeleton, Space, Tag, Typography } from 'antd';
import { Link, useSearchParams } from 'react-router';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { PageHeader } from '@/components/layout/PageHeader';
import { useGetMyComplaintsQuery } from '../api/complaintsApi';
import { getComplaintStatusLabel } from '../utils/complaintLabels';

export default function MyComplaintsPage() {
  const { language, tx } = useLanguage();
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
        title={tx('Khiếu nại của tôi', 'My complaints')}
        description={tx(
          'Theo dõi phản hồi từ chủ sân và quản trị viên.',
          'Track responses from venue owners and administrators.',
        )}
      />
      {result.isLoading && <Skeleton active />}
      {result.isError && <Alert type="error" title={getErrorMessage(result.error, language)} />}
      {result.data?.items.length === 0 && (
        <Empty description={tx('Bạn chưa có khiếu nại.', 'You have no complaints yet.')} />
      )}
      {result.data && result.data.items.length > 0 && (
        <Space orientation="vertical" style={{ width: '100%' }}>
          {result.data.items.map((complaint) => (
            <Card
              key={complaint.id}
              title={`${complaint.code} · ${complaint.title || tx('Khiếu nại đặt sân', 'Booking complaint')}`}
              extra={<Tag>{getComplaintStatusLabel(complaint.status, language)}</Tag>}
            >
              <Typography.Paragraph>{complaint.content}</Typography.Paragraph>
              <Typography.Text type="secondary">{complaint.venue.name}</Typography.Text>
              {complaint.bookingId && (
                <p>
                  <Link to={`/me/bookings/${complaint.bookingId}`}>
                    {tx('Xem đơn liên quan và phản hồi', 'View related booking & responses')}
                  </Link>
                </p>
              )}
              {complaint.adminResponse && (
                <Alert
                  type="info"
                  title={tx('Phản hồi mới nhất', 'Latest response')}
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

