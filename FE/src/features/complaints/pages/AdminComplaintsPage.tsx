import { Alert, App, Button, Card, Descriptions, Empty, Form, Input, Modal, Pagination, Select, Skeleton, Space, Tag, Typography } from 'antd';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { COMPLAINT_STATUSES, COMPLAINT_TRANSITIONS, type AdminComplaintsQuery, type ComplaintStatus } from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { getComplaintStatusLabel } from '@/common/i18n/labels';
import { formatDateTime } from '@/common/utils/format';
import { PageHeader } from '@/components/layout/PageHeader';
import { useGetAdminComplaintsQuery, useUpdateComplaintMutation } from '../api/complaintsApi';
import './AdminComplaintsPage.css';

type ComplaintActionStatus = 'IN_PROGRESS' | 'RESOLVED' | 'REJECTED';
const statusLabelsVi: Record<ComplaintStatus, string> = {
  OPEN: 'Mới gửi',
  IN_PROGRESS: 'Đang xử lý',
  RESOLVED: 'Đã giải quyết',
  REJECTED: 'Từ chối',
};

export default function AdminComplaintsPage() {
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Quản lý khiếu nại', 'Complaint management'));
  const { message } = App.useApp();
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(null);
  const [status, setStatus] = useState<ComplaintActionStatus>('IN_PROGRESS');
  const [response, setResponse] = useState('');
  const rawStatus = params.get('status');
  const statusFilter = COMPLAINT_STATUSES.includes(rawStatus as ComplaintStatus)
    ? (rawStatus as ComplaintStatus)
    : undefined;
  const rawPage = Number(params.get('page') ?? '1');
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const query: AdminComplaintsQuery = { page, pageSize: 10, status: statusFilter };
  const result = useGetAdminComplaintsQuery(query);
  const [update, updateState] = useUpdateComplaintMutation();
  const complaint = result.data?.items.find((item) => item.id === selected);
  const getStatusLabel = (value: ComplaintStatus) =>
    language === 'en' ? getComplaintStatusLabel(value, language) : statusLabelsVi[value];
  const statusOptions = [
    { value: 'ALL', label: tx('Tất cả', 'All') },
    ...COMPLAINT_STATUSES.map((value) => ({ value, label: getStatusLabel(value) })),
  ];
  const openComplaint = (id: string) => {
    const item = result.data?.items.find((entry) => entry.id === id);
    if (!item) return;
    const next = COMPLAINT_TRANSITIONS[item.status]?.[0];
    setSelected(id);
    setStatus((next ?? 'IN_PROGRESS') as ComplaintActionStatus);
    setResponse(item.adminResponse ?? '');
  };
  const submit = async () => {
    if (!selected) return;
    try {
      await update({ id: selected, input: { status, adminResponse: response || undefined } }).unwrap();
      message.success(tx('Đã cập nhật khiếu nại', 'Complaint updated'));
      setSelected(null);
    } catch (error) {
      message.error(getErrorMessage(error, language));
    }
  };
  const updateFilter = (value: string) => {
    const next = new URLSearchParams(params);
    if (value === 'ALL') next.delete('status');
    else next.set('status', value);
    next.set('page', '1');
    setParams(next);
  };
  const transitions = complaint ? (COMPLAINT_TRANSITIONS[complaint.status] ?? []) : [];
  const isReadOnly = transitions.length === 0;
  return (
    <div className="admin-complaints-page">
      <PageHeader
        title={tx('Quản lý khiếu nại', 'Complaint management')}
        description={tx(
          'Tiếp nhận, phân loại và xử lý phản ánh từ khách hàng.',
          'Review, triage, and resolve customer complaints.',
        )}
      />
      <Card className="admin-complaints-toolbar" variant="borderless">
        <Space wrap>
          <Select value={statusFilter ?? 'ALL'} options={statusOptions} onChange={updateFilter} />
          <Tag color="orange">
            {tx(`Đang hiển thị: ${result.data?.total ?? 0}`, `Showing: ${result.data?.total ?? 0}`)}
          </Tag>
        </Space>
      </Card>
      {result.isLoading && <Skeleton active />}
      {result.isError && <Alert type="error" title={getErrorMessage(result.error, language)} />}
      {result.data && result.data.items.length === 0 && (
        <Empty description={tx('Chưa có khiếu nại.', 'No complaints yet.')} />
      )}
      {result.data && result.data.items.length > 0 && (
        <Card className="admin-complaints-list" variant="borderless">
          <div className="admin-complaints-items">
            {result.data.items.map((item) => {
              const terminal = COMPLAINT_TRANSITIONS[item.status].length === 0;
              return (
                <article className="admin-complaint-item" key={item.id}>
                  <div className="admin-complaint-main">
                    <div className="admin-complaint-heading">
                      <Typography.Title level={5}>{item.title}</Typography.Title>
                      <Tag>{getStatusLabel(item.status)}</Tag>
                    </div>
                    <Typography.Paragraph ellipsis={{ rows: 2 }}>{item.content}</Typography.Paragraph>
                    <Typography.Text type="secondary">
                      {item.venue.name} · {item.author.fullName}
                    </Typography.Text>
                  </div>
                  <Button
                    type={terminal ? 'default' : 'primary'}
                    ghost={!terminal}
                    onClick={() => openComplaint(item.id)}
                  >
                    {terminal ? tx('Xem chi tiết', 'View details') : tx('Xử lý', 'Handle')}
                  </Button>
                </article>
              );
            })}
          </div>
          <Pagination
            current={result.data.page}
            pageSize={result.data.pageSize}
            total={result.data.total}
            showSizeChanger={false}
            onChange={(nextPage) => {
              const next = new URLSearchParams(params);
              next.set('page', String(nextPage));
              setParams(next);
            }}
          />
        </Card>
      )}
      <Modal
        title={isReadOnly ? tx('Chi tiết khiếu nại', 'Complaint details') : tx('Xử lý khiếu nại', 'Handle complaint')}
        open={Boolean(selected && complaint)}
        confirmLoading={updateState.isLoading}
        okText={tx('Cập nhật', 'Update')}
        cancelText={tx('Đóng', 'Close')}
        footer={
          isReadOnly
            ? <Button onClick={() => setSelected(null)}>{tx('Đóng', 'Close')}</Button>
            : undefined
        }
        onCancel={() => setSelected(null)}
        onOk={() => void submit()}
      >
        {complaint && (
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label={tx('Tiêu đề', 'Title')}>
                <Typography.Text strong>{complaint.title}</Typography.Text>
              </Descriptions.Item>
              <Descriptions.Item label={tx('Trạng thái', 'Status')}>
                <Tag>{getStatusLabel(complaint.status)}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label={tx('Cụm sân', 'Venue')}>
                {complaint.venue.name}
              </Descriptions.Item>
              <Descriptions.Item label={tx('Người gửi', 'Author')}>
                {complaint.author.fullName} ({complaint.author.email})
              </Descriptions.Item>
              {complaint.bookingCode && (
                <Descriptions.Item label={tx('Mã đơn', 'Booking code')}>
                  {complaint.bookingCode}
                </Descriptions.Item>
              )}
              <Descriptions.Item label={tx('Thời gian gửi', 'Submitted at')}>
                {formatDateTime(complaint.createdAt)}
              </Descriptions.Item>
              <Descriptions.Item label={tx('Nội dung', 'Content')}>
                <Typography.Paragraph style={{ marginBottom: 0, whiteSpace: 'pre-wrap' }}>
                  {complaint.content}
                </Typography.Paragraph>
              </Descriptions.Item>
              {complaint.adminResponse && (
                <Descriptions.Item label={tx('Phản hồi trước đó', 'Previous response')}>
                  <Typography.Paragraph style={{ marginBottom: 0, whiteSpace: 'pre-wrap' }}>
                    {complaint.adminResponse}
                  </Typography.Paragraph>
                </Descriptions.Item>
              )}
            </Descriptions>
            {!isReadOnly && (
              <Form layout="vertical">
                <Form.Item label={tx('Trạng thái mới', 'New status')}>
                  <Select
                    value={status}
                    options={transitions.map((value) => ({ value, label: getStatusLabel(value) }))}
                    onChange={(value) => setStatus(value as ComplaintActionStatus)}
                  />
                </Form.Item>
                <Form.Item label={tx('Phản hồi', 'Response')}>
                  <Input.TextArea
                    value={response}
                    onChange={(event) => setResponse(event.target.value)}
                    maxLength={2000}
                    showCount
                  />
                </Form.Item>
              </Form>
            )}
          </Space>
        )}
      </Modal>
    </div>
  );
}
