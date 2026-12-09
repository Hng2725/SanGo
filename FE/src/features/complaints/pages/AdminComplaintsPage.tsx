import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Input,
  Pagination,
  Select,
  Skeleton,
  Table,
  Tag,
} from 'antd';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import dayjs from 'dayjs';
import {
  COMPLAINT_STATUSES,
  COMPLAINT_STATUS_LABELS,
  COMPLAINT_TYPES,
  COMPLAINT_TYPE_LABELS,
  COMPLAINT_TRANSITIONS,
  getComplaintSlaInfo,
  type ComplaintStatus,
  type ComplaintType,
} from '@sango/shared';
import { useListOwnerVenuesQuery } from '@/features/owner-venues';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
<<<<<<< HEAD
import { formatDateTime } from '@/common/utils/format';
=======
import { getComplaintStatusLabel } from '@/common/i18n/labels';
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
import { PageHeader } from '@/components/layout/PageHeader';
import {
  useGetManagedComplaintsQuery,
  useGetComplaintVenueOptionsQuery,
} from '../api/complaintsApi';
import { useComplaintClock } from '../hooks/useComplaintClock';
import './AdminComplaintsPage.css';

<<<<<<< HEAD
export default function AdminComplaintsPage() {
  useDocumentTitle('Quản lý khiếu nại');
  const role = useLocation().pathname.startsWith('/owner') ? 'owner' : 'admin';
  const navigate = useNavigate();
  const now = useComplaintClock();
  const [params, setParams] = useSearchParams();
  const rawStatus = params.get('status');
  const rawType = params.get('type');
  const page = Math.max(1, Number(params.get('page')) || 1);
  const status = COMPLAINT_STATUSES.find((value) => value === rawStatus);
  const type = COMPLAINT_TYPES.find((value) => value === rawType);
  const result = useGetManagedComplaintsQuery({
    role,
    query: {
      page,
      pageSize: 10,
      status,
      type,
      venueId: params.get('venueId') || undefined,
      from: params.get('from') || undefined,
      to: params.get('to') || undefined,
      q: params.get('q') || undefined,
    },
  });
  const venues = useListOwnerVenuesQuery(undefined, { skip: role !== 'owner' });
  const adminVenues = useGetComplaintVenueOptionsQuery(undefined, { skip: role !== 'admin' });
  const update = (key: string, value?: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.set('page', '1');
    setParams(next);
  };
  return (
    <div className="admin-complaints-page">
      <PageHeader
        title="Quản lý khiếu nại"
        description="Tiếp nhận và theo dõi phản ánh của khách hàng."
      />
      <div className="complaint-filters">
        <Input.Search
          aria-label="Tìm khiếu nại"
          placeholder="Tìm mã khiếu nại, mã đơn, tên khách"
          defaultValue={params.get('q') ?? ''}
          allowClear
          onSearch={(value) => update('q', value)}
        />
        <Select
          aria-label="Lọc trạng thái"
          placeholder="Tất cả trạng thái"
          allowClear
          value={status}
          onChange={(value: ComplaintStatus | undefined) => update('status', value)}
          options={COMPLAINT_STATUSES.map((value) => ({
            value,
            label: COMPLAINT_STATUS_LABELS[value],
          }))}
        />
        <Select
          aria-label="Lọc loại khiếu nại"
          placeholder="Tất cả loại"
          allowClear
          value={type}
          onChange={(value: ComplaintType | undefined) => update('type', value)}
          options={COMPLAINT_TYPES.map((value) => ({ value, label: COMPLAINT_TYPE_LABELS[value] }))}
        />
        <Select
          aria-label="Lọc cụm sân"
          placeholder="Tất cả cụm sân"
          allowClear
          value={params.get('venueId') || undefined}
          onChange={(value: string | undefined) => update('venueId', value)}
          options={((role === 'owner' ? venues.data : adminVenues.data) ?? []).map((venue) => ({
            value: venue.id,
            label: venue.name,
          }))}
        />
        <DatePicker.RangePicker
          aria-label="Khoảng ngày gửi"
          format="DD/MM/YYYY"
          value={
            params.get('from') && params.get('to')
              ? [dayjs(params.get('from')), dayjs(params.get('to'))]
              : null
          }
          onChange={(dates) => {
            const next = new URLSearchParams(params);
            if (dates?.[0] && dates[1]) {
              next.set('from', dates[0].format('YYYY-MM-DD'));
              next.set('to', dates[1].format('YYYY-MM-DD'));
            } else {
              next.delete('from');
              next.delete('to');
            }
            next.set('page', '1');
            setParams(next);
          }}
        />
      </div>
      {result.isLoading ? (
        <Skeleton active />
      ) : result.isError ? (
        <Alert
          type="error"
          showIcon
          title={getErrorMessage(result.error)}
          action={<Button onClick={() => void result.refetch()}>Thử lại</Button>}
        />
      ) : !result.data?.items.length ? (
        <Empty description="Chưa có khiếu nại phù hợp." />
      ) : (
        <>
          <Table
            rowKey="id"
            dataSource={result.data.items}
            pagination={false}
            scroll={{ x: 850 }}
            onRow={(item) => ({
              onClick: () => navigate(`/${role}/complaints/${item.id}`),
              style: { cursor: 'pointer' },
            })}
            columns={[
              { title: 'Mã khiếu nại', render: (_, item) => <strong>{item.code}</strong> },
              { title: 'Loại', render: (_, item) => COMPLAINT_TYPE_LABELS[item.type] },
              {
                title: 'Đơn / Cụm sân',
                render: (_, item) => (
                  <>
                    {item.bookingCode ?? '–'}
                    <br />
                    {item.venue.name}
                  </>
                ),
              },
              { title: 'Khách hàng', render: (_, item) => item.author.fullName },
              {
                title: 'Trạng thái',
                render: (_, item) => <Tag>{COMPLAINT_STATUS_LABELS[item.status]}</Tag>,
              },
              { title: 'Ngày gửi', render: (_, item) => formatDateTime(item.createdAt) },
              {
                title: 'Hạn xử lý',
                render: (_, item) => {
                  const sla = getComplaintSlaInfo({
                    status: item.status,
                    firstRespondedAt: item.firstRespondedAt
                      ? new Date(item.firstRespondedAt)
                      : null,
                    firstResponseDueAt: new Date(item.firstResponseDueAt),
                    dueAt: new Date(item.dueAt),
                    now,
                  });
                  return (
                    <span className={sla.isOverdue ? 'complaint-overdue' : ''}>{sla.label}</span>
                  );
                },
              },
              {
                title: 'Thao tác',
                render: (_, item) => (
                  <Button
                    disabled={COMPLAINT_TRANSITIONS[item.status].length === 0}
                    onClick={(event) => {
                      event.stopPropagation();
                      navigate(`/${role}/complaints/${item.id}`);
                    }}
                  >
                    Xử lý
                  </Button>
                ),
              },
            ]}
          />
          <Pagination
            current={page}
            pageSize={10}
            total={result.data.total}
            showSizeChanger={false}
            onChange={(value) => update('page', String(value))}
          />
        </>
      )}
=======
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
  const query: AdminComplaintsQuery = { page: Number(params.get('page') ?? '1'), pageSize: 10, status: statusFilter };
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
  return (
    <div className="admin-complaints-page">
      <PageHeader
        title={tx('Quản lý khiếu nại', 'Complaint management')}
        description={tx(
          'Tiếp nhận, phân loại và xử lý phản ánh từ khách hàng.',
          'Review, triage, and resolve customer complaints.',
        )}
      />
      <Card className="admin-complaints-toolbar" bordered={false}>
        <Space wrap>
          <Select value={statusFilter ?? 'ALL'} options={statusOptions} onChange={updateFilter} />
          <Tag color="orange">
            {tx(`Đang hiển thị: ${result.data?.total ?? 0}`, `Showing: ${result.data?.total ?? 0}`)}
          </Tag>
        </Space>
      </Card>
      {result.isLoading && <Skeleton active />}
      {result.isError && <Alert type="error" message={getErrorMessage(result.error, language)} />}
      {result.data && result.data.items.length === 0 && (
        <Empty description={tx('Chưa có khiếu nại.', 'No complaints yet.')} />
      )}
      {result.data && result.data.items.length > 0 && (
        <Card className="admin-complaints-list" bordered={false}>
          <div className="admin-complaints-items">
            {result.data.items.map((item) => (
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
                  type="primary"
                  ghost
                  disabled={COMPLAINT_TRANSITIONS[item.status].length === 0}
                  onClick={() => openComplaint(item.id)}
                >
                  {tx('Xử lý', 'Handle')}
                </Button>
              </article>
            ))}
          </div>
          <Pagination
            current={result.data.page}
            pageSize={result.data.pageSize}
            total={result.data.total}
            showSizeChanger={false}
            onChange={(page) => {
              const next = new URLSearchParams(params);
              next.set('page', String(page));
              setParams(next);
            }}
          />
        </Card>
      )}
      <Modal
        title={tx('Xử lý khiếu nại', 'Handle complaint')}
        open={Boolean(selected)}
        confirmLoading={updateState.isLoading}
        onCancel={() => setSelected(null)}
        onOk={() => void submit()}
      >
        <Form layout="vertical">
          <Form.Item label={tx('Trạng thái', 'Status')}>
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
      </Modal>
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
    </div>
  );
}
