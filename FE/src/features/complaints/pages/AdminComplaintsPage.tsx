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
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { formatDateTime } from '@/common/utils/format';
import { PageHeader } from '@/components/layout/PageHeader';
import {
  useGetManagedComplaintsQuery,
  useGetComplaintVenueOptionsQuery,
} from '../api/complaintsApi';
import { useComplaintClock } from '../hooks/useComplaintClock';
import './AdminComplaintsPage.css';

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
    </div>
  );
}

