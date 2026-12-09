import { Alert, Button, Card, Empty, Pagination, Select, Skeleton, Space, Tag, Typography } from 'antd';
import { useSearchParams } from 'react-router';
import {
  COMPLAINT_STATUSES,
  type AdminComplaintsQuery,
  type ComplaintStatus,
} from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { getComplaintStatusLabel } from '@/common/i18n/labels';
import { formatDateTime } from '@/common/utils/format';
import { PageHeader } from '@/components/layout/PageHeader';
import { useGetOwnerComplaintsQuery } from '../api/complaintsApi';
import styles from './OwnerComplaintsPage.module.css';

const statusLabelsVi: Record<ComplaintStatus, string> = {
  OPEN: 'Mới gửi',
  IN_PROGRESS: 'Đang xử lý',
  RESOLVED: 'Đã giải quyết',
  REJECTED: 'Từ chối',
};

const statusColors: Record<ComplaintStatus, string> = {
  OPEN: 'gold',
  IN_PROGRESS: 'blue',
  RESOLVED: 'green',
  REJECTED: 'red',
};

function isComplaintStatus(value: string | null): value is ComplaintStatus {
  return value !== null && COMPLAINT_STATUSES.some((status) => status === value);
}

export default function OwnerComplaintsPage() {
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Khiếu nại về sân', 'Venue complaints'));
  const [params, setParams] = useSearchParams();

  const rawStatus = params.get('status');
  const statusFilter = isComplaintStatus(rawStatus) ? rawStatus : undefined;
  const rawPage = Number(params.get('page') ?? '1');
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;

  const query: AdminComplaintsQuery = { page, pageSize: 10, status: statusFilter };
  const result = useGetOwnerComplaintsQuery(query);

  const getStatusLabel = (status: ComplaintStatus) =>
    language === 'en' ? getComplaintStatusLabel(status, language) : statusLabelsVi[status];

  const statusOptions = [
    { value: 'ALL', label: tx('Tất cả trạng thái', 'All statuses') },
    ...COMPLAINT_STATUSES.map((value) => ({ value, label: getStatusLabel(value) })),
  ];

  const updateStatusFilter = (value: string) => {
    const next = new URLSearchParams(params);
    if (value === 'ALL') next.delete('status');
    else next.set('status', value);
    next.set('page', '1');
    setParams(next);
  };

  const changePage = (nextPage: number) => {
    const next = new URLSearchParams(params);
    next.set('page', String(nextPage));
    setParams(next);
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title={tx('Khiếu nại về sân', 'Venue complaints')}
        description={tx(
          'Theo dõi các khiếu nại của khách hàng liên quan đến cụm sân của bạn và phản hồi từ quản trị viên.',
          'Review customer complaints filed against your venues and administrator responses.',
        )}
      />

      <Card className={styles.toolbar} variant="borderless">
        <Space wrap>
          <Select
            aria-label={tx('Lọc theo trạng thái khiếu nại', 'Filter by complaint status')}
            value={statusFilter ?? 'ALL'}
            options={statusOptions}
            onChange={updateStatusFilter}
            style={{ minWidth: 180 }}
          />
          <Tag>
            {tx(
              `Tổng: ${result.data?.total ?? 0} khiếu nại`,
              `Total: ${result.data?.total ?? 0} complaints`,
            )}
          </Tag>
        </Space>
      </Card>

      {result.isLoading && <Skeleton active paragraph={{ rows: 6 }} />}

      {result.isError && (
        <Alert
          type="error"
          showIcon
          title={getErrorMessage(result.error, language)}
          action={
            <Button size="small" onClick={() => void result.refetch()}>
              {tx('Thử lại', 'Retry')}
            </Button>
          }
        />
      )}

      {result.data && result.data.items.length === 0 && (
        <Empty
          description={tx(
            'Chưa có khiếu nại nào cho cụm sân của bạn.',
            'No complaints have been filed against your venues yet.',
          )}
        />
      )}

      {result.data && result.data.items.length > 0 && (
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          {result.data.items.map((complaint) => (
            <Card key={complaint.id} className={styles.card} variant="borderless">
              <div className={styles.header}>
                <h2 className={styles.title}>{complaint.title}</h2>
                <Tag color={statusColors[complaint.status]}>{getStatusLabel(complaint.status)}</Tag>
              </div>
              <div className={styles.meta}>
                <span className={styles.metaItem}>
                  <Typography.Text type="secondary">{tx('Cụm sân:', 'Venue:')}</Typography.Text>
                  <Typography.Text strong>{complaint.venue.name}</Typography.Text>
                </span>
                {complaint.bookingCode && (
                  <span className={styles.metaItem}>
                    <Typography.Text type="secondary">{tx('Mã đơn:', 'Booking code:')}</Typography.Text>
                    <Typography.Text strong>{complaint.bookingCode}</Typography.Text>
                  </span>
                )}
                <span className={styles.metaItem}>
                  <Typography.Text type="secondary">{tx('Khách hàng:', 'Customer:')}</Typography.Text>
                  <Typography.Text>{complaint.author.fullName}</Typography.Text>
                </span>
                <span className={styles.metaItem}>
                  <Typography.Text type="secondary">{tx('Thời gian gửi:', 'Submitted:')}</Typography.Text>
                  <time dateTime={complaint.createdAt}>{formatDateTime(complaint.createdAt)}</time>
                </span>
              </div>
              <Typography.Paragraph className={styles.content}>
                {complaint.content}
              </Typography.Paragraph>
              {complaint.adminResponse && (
                <Alert
                  className={styles.adminResponse}
                  type="info"
                  title={tx('Phản hồi quản trị viên', 'Administrator response')}
                  description={complaint.adminResponse}
                />
              )}
            </Card>
          ))}
          <div className={styles.pagination}>
            <Pagination
              current={result.data.page}
              pageSize={result.data.pageSize}
              total={result.data.total}
              showSizeChanger={false}
              onChange={changePage}
            />
          </div>
        </Space>
      )}
    </div>
  );
}