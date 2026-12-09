import {
  Alert,
  App,
  Button,
  Form,
  Input,
  InputNumber,
  Select,
  Skeleton,
  Steps,
  Tag,
  Timeline,
} from 'antd';
import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import {
  COMPLAINT_DESIRED_RESOLUTION_LABELS,
  COMPLAINT_RESOLUTION_TYPES,
  COMPLAINT_RESOLUTION_TYPE_LABELS,
  COMPLAINT_STATUS_LABELS,
  COMPLAINT_TRANSITIONS,
  COMPLAINT_TYPE_LABELS,
  getComplaintSlaInfo,
  updateComplaintSchema,
  type ComplaintStatus,
  type UpdateComplaintInput,
} from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { formatCurrency, formatDateTime } from '@/common/utils/format';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import { useGetComplaintQuery, useUpdateComplaintMutation } from '../api/complaintsApi';
import { ComplaintAttachment } from '../components/ComplaintAttachment';
import { useComplaintClock } from '../hooks/useComplaintClock';
import './AdminComplaintsPage.css';

function HandleForm({ complaintId, role }: { complaintId: string; role: 'admin' | 'owner' }) {
  const detail = useGetComplaintQuery({ id: complaintId, role });
  const [update, state] = useUpdateComplaintMutation();
  const { message } = App.useApp();
  const [form] = Form.useForm<UpdateComplaintInput>();
  const [validationError, setValidationError] = useState('');
  const status = Form.useWatch('status', form) as ComplaintStatus | undefined;
  const resolution = Form.useWatch(
    'resolutionType',
    form,
  ) as UpdateComplaintInput['resolutionType'];
  if (!detail.data) return null;
  const item = detail.data;
  if (COMPLAINT_TRANSITIONS[item.status].length === 0) {
    return <Section title="Xử lý khiếu nại"><Alert type="info" showIcon title="Khiếu nại đã được đóng" description="Bạn có thể xem lại thông tin và lịch sử xử lý." /></Section>;
  }
  const save = async (draft: boolean) => {
    setValidationError('');
    const values = form.getFieldsValue();
    const parsed = updateComplaintSchema.safeParse({ ...values, isDraft: draft });
    if (!parsed.success) {
      setValidationError(parsed.error.issues[0]?.message ?? 'Vui lòng kiểm tra thông tin xử lý');
      form.setFields(
        parsed.error.issues.map((issue) => ({
          name: issue.path[0] as keyof UpdateComplaintInput,
          errors: [issue.message],
        })),
      );
      return;
    }
    if (
      item.booking &&
      parsed.data.refundAmount &&
      parsed.data.refundAmount > item.booking.totalPrice
    ) {
      form.setFields([
        { name: 'refundAmount', errors: ['Số tiền hoàn không được vượt quá giá trị đơn.'] },
      ]);
      setValidationError('Số tiền hoàn không được vượt quá giá trị đơn.');
      return;
    }
    if (
      !draft &&
      parsed.data.status === 'RESOLVED' &&
      parsed.data.resolutionType === 'FULL_REFUND' &&
      item.booking &&
      parsed.data.refundAmount !== item.booking.totalPrice
    ) {
      form.setFields([
        { name: 'refundAmount', errors: ['Hoàn tiền toàn phần phải bằng tổng tiền đơn đặt.'] },
      ]);
      setValidationError('Hoàn tiền toàn phần phải bằng tổng tiền đơn đặt.');
      return;
    }
    try {
      await update({ role, id: complaintId, input: parsed.data }).unwrap();
      void message.success(draft ? 'Đã lưu nháp' : 'Đã cập nhật khiếu nại');
    } catch (error) {
      void message.error(getErrorMessage(error));
    }
  };
  return (
    <Section title="Xử lý khiếu nại">
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          status: item.draftStatus ?? undefined,
          assigneeId: item.assigneeId ?? undefined,
          adminResponse: item.draftResponse ?? item.adminResponse ?? '',
          internalNote: item.internalNote ?? '',
          resolutionType: item.resolutionType ?? undefined,
          refundAmount: item.refundAmount ?? undefined,
          rejectReason: item.draftRejectReason ?? item.rejectReason ?? '',
        }}
      >
        <Form.Item name="assigneeId" label="Người phụ trách">
          <Select
            allowClear
            placeholder="Chọn người phụ trách"
            options={item.assigneeOptions.map((p) => ({
              value: p.id,
              label: `${p.fullName} (${p.roleLabel})`,
            }))}
          />
        </Form.Item>
        <Form.Item name="status" label="Chuyển trạng thái">
          <Select
            placeholder="Chọn trạng thái"
            options={COMPLAINT_TRANSITIONS[item.status].map((value) => ({
              value,
              label: COMPLAINT_STATUS_LABELS[value],
            }))}
          />
        </Form.Item>
        {status === 'RESOLVED' && (
          <>
            <Form.Item name="resolutionType" label="Hình thức giải quyết">
              <Select
                options={COMPLAINT_RESOLUTION_TYPES.map((value) => ({
                  value,
                  label: COMPLAINT_RESOLUTION_TYPE_LABELS[value],
                }))}
              />
            </Form.Item>
            {(resolution === 'FULL_REFUND' || resolution === 'PARTIAL_REFUND') && (
              <>
                <Form.Item name="refundAmount" label="Số tiền hoàn">
                  <InputNumber
                    min={1}
                    max={item.booking?.totalPrice}
                    style={{ width: '100%' }}
                    addonAfter="₫"
                  />
                </Form.Item>
                <Alert
                  type="warning"
                  showIcon
                  title="Số tiền hoàn cần được xử lý thủ công"
                  description="Xác nhận khiếu nại chỉ ghi nhận yêu cầu hoàn tiền, không tự chuyển tiền."
                />
              </>
            )}
          </>
        )}
        {status === 'REJECTED' && (
          <Form.Item name="rejectReason" label="Lý do từ chối">
            <Input.TextArea rows={3} maxLength={2000} showCount />
          </Form.Item>
        )}
        <Form.Item name="adminResponse" label="Phản hồi gửi khách">
          <Input.TextArea rows={4} maxLength={2000} showCount />
        </Form.Item>
        <Form.Item name="internalNote" label="Ghi chú nội bộ">
          <Input.TextArea rows={3} maxLength={2000} showCount />
        </Form.Item>
        {validationError && <Alert type="error" showIcon title={validationError} />}
        <div className="complaint-actions">
          <Button loading={state.isLoading} onClick={() => void save(true)}>
            Lưu nháp
          </Button>
          <Button
            type="primary"
            loading={state.isLoading}
            disabled={COMPLAINT_TRANSITIONS[item.status].length === 0}
            onClick={() => void save(false)}
          >
            Xác nhận &amp; gửi khách
          </Button>
        </div>
      </Form>
    </Section>
  );
}

export default function ComplaintDetailPage() {
  const now = useComplaintClock();
  const { id = '' } = useParams();
  const role = useLocation().pathname.startsWith('/owner') ? 'owner' : 'admin';
  const result = useGetComplaintQuery({ id, role }, { skip: !id });
  useDocumentTitle('Chi tiết khiếu nại');
  if (result.isLoading) return <Skeleton active />;
  if (result.isError || !result.data)
    return (
      <Alert
        type="error"
        showIcon
        title={getErrorMessage(result.error)}
        action={<Button onClick={() => void result.refetch()}>Thử lại</Button>}
      />
    );
  const item = result.data;
  const sla = getComplaintSlaInfo({
    status: item.status,
    firstRespondedAt: item.firstRespondedAt ? new Date(item.firstRespondedAt) : null,
    firstResponseDueAt: new Date(item.firstResponseDueAt),
    dueAt: new Date(item.dueAt),
    now,
  });
  const step =
    item.status === 'OPEN'
      ? 0
      : item.status === 'IN_PROGRESS' || item.status === 'WAITING_CUSTOMER'
        ? 1
        : 2;
  return (
    <div className="complaint-detail">
      <Link to={`/${role}/complaints`}>← Quay lại danh sách</Link>
      <PageHeader
        title={`Khiếu nại ${item.code}`}
        description={`${COMPLAINT_TYPE_LABELS[item.type]} · ${item.author.fullName} · ${formatDateTime(item.createdAt)}`}
        extra={<Tag>{COMPLAINT_STATUS_LABELS[item.status]}</Tag>}
      />
      <Steps
        size="small"
        current={step}
        items={[
          { title: 'Mới gửi' },
          { title: 'Đang xử lý' },
          { title: item.status === 'REJECTED' ? 'Từ chối' : 'Đã giải quyết' },
        ]}
      />
      <div className="complaint-detail-grid">
        <div className="complaint-detail-column">
          <Section title="Nội dung khiếu nại">
            <p>
              <strong>{item.title || COMPLAINT_TYPE_LABELS[item.type]}</strong>
            </p>
            <p>{item.content}</p>
            <p>Mong muốn: {COMPLAINT_DESIRED_RESOLUTION_LABELS[item.desiredResolution]}</p>
            {item.requestedAmount != null && (
              <p>Số tiền đề nghị: {formatCurrency(item.requestedAmount)}</p>
            )}
            {item.contactPhone && <p>Liên hệ: {item.contactPhone}</p>}
            <div className="complaint-attachments">
              {item.attachments.map((file) => (
                <ComplaintAttachment key={file.id} {...file} />
              ))}
            </div>
          </Section>
          <Section title="Đơn liên quan">
            {item.booking ? (
              <>
                <p>
                  {role === 'owner' ? (
                    <Link to={`/owner/bookings?highlight=${item.booking.id}`}>
                      {item.booking.code}
                    </Link>
                  ) : (
                    item.booking.code
                  )}{' '}
                  · {item.booking.venueName} / {item.booking.courtName}
                </p>
                <p>
                  {formatDateTime(item.booking.startAt)} – {formatDateTime(item.booking.endAt)}
                </p>
                <p>
                  {formatCurrency(item.booking.totalPrice)} · {item.booking.paymentStatusLabel}
                </p>
              </>
            ) : (
              <p>Không có đơn liên quan.</p>
            )}
          </Section>
          <Section title="Lịch sử xử lý">
            <Timeline
              items={item.events.map((event) => ({
                children: (
                  <>
                    <strong>{event.actorName ?? 'Hệ thống'}</strong> ·{' '}
                    {formatDateTime(event.createdAt)}
                    <p>{event.message}</p>
                  </>
                ),
              }))}
            />
          </Section>
        </div>
        <div className="complaint-detail-column">
          <Section title="Thời hạn xử lý">
            <p className={sla.isOverdue ? 'complaint-overdue' : ''}>{sla.label}</p>
            <p>Phản hồi đầu tiên: {formatDateTime(item.firstResponseDueAt)}</p>
            <p>Giải quyết: {formatDateTime(item.dueAt)}</p>
          </Section>
          <HandleForm key={`${item.id}-${item.updatedAt}`} complaintId={id} role={role} />
        </div>
      </div>
    </div>
  );
}
