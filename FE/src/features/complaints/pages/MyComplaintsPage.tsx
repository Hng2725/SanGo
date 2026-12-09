import { Alert, Card, Empty, Pagination, Skeleton, Space, Tag, Typography } from 'antd';
import { useSearchParams } from 'react-router';
import type { ComplaintStatus } from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { getComplaintStatusLabel } from '@/common/i18n/labels';
import { PageHeader } from '@/components/layout/PageHeader';
import { useGetMyComplaintsQuery } from '../api/complaintsApi';

const statusLabelsVi: Record<ComplaintStatus, string> = {
  OPEN: 'Mới gửi',
  IN_PROGRESS: 'Đang xử lý',
  RESOLVED: 'Đã giải quyết',
  REJECTED: 'Từ chối',
};

export default function MyComplaintsPage() {
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Khiếu nại của tôi', 'My complaints'));
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('page') ?? '1');
  const result = useGetMyComplaintsQuery({ page: Number.isFinite(page) && page > 0 ? page : 1, pageSize: 10 });
  const getStatusLabel = (status: ComplaintStatus) =>
    language === 'en' ? getComplaintStatusLabel(status, language) : statusLabelsVi[status];
  return (
    <>
      <PageHeader
        title={tx('Khiếu nại của tôi', 'My complaints')}
        description={tx('Theo dõi phản hồi từ quản trị viên.', 'Track responses from administrators.')}
      />
      {result.isLoading && <Skeleton active />}
      {result.isError && <Alert type="error" message={getErrorMessage(result.error, language)} />}
      {result.data?.items.length === 0 && (
        <Empty description={tx('Bạn chưa có khiếu nại.', 'You have no complaints yet.')} />
      )}
      {result.data && result.data.items.length > 0 && (
        <Space direction="vertical" style={{ width: '100%' }}>
          {result.data.items.map((complaint) => (
            <Card
              key={complaint.id}
              title={complaint.title}
              extra={<Tag>{getStatusLabel(complaint.status)}</Tag>}
            >
              <Typography.Paragraph>{complaint.content}</Typography.Paragraph>
              <Typography.Text type="secondary">{complaint.venue.name}</Typography.Text>
              {complaint.adminResponse && (
                <Alert
                  type="info"
                  message={tx('Phản hồi quản trị viên', 'Administrator response')}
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
