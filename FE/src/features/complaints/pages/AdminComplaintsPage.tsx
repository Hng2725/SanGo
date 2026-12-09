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
  COMPLAINT_TYPES,
  COMPLAINT_TRANSITIONS,
  getComplaintSlaInfo,
  type ComplaintStatus,
  type ComplaintType,
} from '@sango/shared';
import { useListOwnerVenuesQuery } from '@/features/owner-venues';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { formatDateTime } from '@/common/utils/format';
import { PageHeader } from '@/components/layout/PageHeader';
import {
  useGetManagedComplaintsQuery,
  useGetComplaintVenueOptionsQuery,
} from '../api/complaintsApi';
import { useComplaintClock } from '../hooks/useComplaintClock';
import {
  getComplaintSlaLabel,
  getComplaintStatusLabel,
  getComplaintTypeLabel,
} from '../utils/complaintLabels';
import './AdminComplaintsPage.css';

export default function AdminComplaintsPage() {
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Quản lý khiếu nại', 'Complaint management'));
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
        title={tx('Quản lý khiếu nại', 'Complaint management')}
        description={tx(
          'Tiếp nhận và theo dõi phản ánh của khách hàng.',
          'Receive and track customer complaints.',
        )}
      />
      <div className="complaint-filters">
        <Input.Search
          aria-label={tx('Tìm khiếu nại', 'Search complaints')}
          placeholder={tx(
            'Tìm mã khiếu nại, mã đơn, tên khách',
            'Search complaint code, booking code, customer',
          )}
          defaultValue={params.get('q') ?? ''}
          allowClear
          onSearch={(value) => update('q', value)}
        />
        <Select
          aria-label={tx('Lọc trạng thái', 'Filter by status')}
          placeholder={tx('Tất cả trạng thái', 'All statuses')}
          allowClear
          value={status}
          onChange={(value: ComplaintStatus | undefined) => update('status', value)}
          options={COMPLAINT_STATUSES.map((value) => ({
            value,
            label: getComplaintStatusLabel(value, language),
          }))}
        />
        <Select
          aria-label={tx('Lọc loại khiếu nại', 'Filter by complaint type')}
          placeholder={tx('Tất cả loại', 'All types')}
          allowClear
          value={type}
          onChange={(value: ComplaintType | undefined) => update('type', value)}
          options={COMPLAINT_TYPES.map((value) => ({
            value,
            label: getComplaintTypeLabel(value, language),
          }))}
        />
        <Select
          aria-label={tx('Lọc cụm sân', 'Filter by venue')}
          placeholder={tx('Tất cả cụm sân', 'All venues')}
          allowClear
          value={params.get('venueId') || undefined}
          onChange={(value: string | undefined) => update('venueId', value)}
          options={((role === 'owner' ? venues.data : adminVenues.data) ?? []).map((venue) => ({
            value: venue.id,
            label: venue.name,
          }))}
        />
        <DatePicker.RangePicker
          aria-label={tx('Khoảng ngày gửi', 'Submitted date range')}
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
          title={getErrorMessage(result.error, language)}
          action={<Button onClick={() => void result.refetch()}>{tx('Thử lại', 'Retry')}</Button>}
        />
      ) : !result.data?.items.length ? (
        <Empty description={tx('Chưa có khiếu nại phù hợp.', 'No matching complaints found.')} />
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
              {
                title: tx('Mã khiếu nại', 'Code'),
                render: (_, item) => <strong>{item.code}</strong>,
              },
              {
                title: tx('Loại', 'Type'),
                render: (_, item) => getComplaintTypeLabel(item.type, language),
              },
              {
                title: tx('Đơn / Cụm sân', 'Booking / Venue'),
                render: (_, item) => (
                  <>
                    {item.bookingCode ?? '–'}
                    <br />
                    {item.venue.name}
                  </>
                ),
              },
              {
                title: tx('Khách hàng', 'Customer'),
                render: (_, item) => item.author.fullName,
              },
              {
                title: tx('Trạng thái', 'Status'),
                render: (_, item) => <Tag>{getComplaintStatusLabel(item.status, language)}</Tag>,
              },
              {
                title: tx('Ngày gửi', 'Submitted'),
                render: (_, item) => formatDateTime(item.createdAt),
              },
              {
                title: tx('Hạn xử lý', 'SLA due'),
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
                    <span className={sla.isOverdue ? 'complaint-overdue' : ''}>
                      {getComplaintSlaLabel(sla, item.status, language)}
                    </span>
                  );
                },
              },
              {
                title: tx('Thao tác', 'Actions'),
                render: (_, item) => (
                  <Button
                    disabled={COMPLAINT_TRANSITIONS[item.status].length === 0}
                    onClick={(event) => {
                      event.stopPropagation();
                      navigate(`/${role}/complaints/${item.id}`);
                    }}
                  >
                    {tx('Xử lý', 'Handle')}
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

