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
  COMPLAINT_RESOLUTION_TYPES,
  COMPLAINT_TRANSITIONS,
  getComplaintSlaInfo,
  updateComplaintSchema,
  type ComplaintStatus,
  type UpdateComplaintInput,
} from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { translateValidationMessage } from '@/common/i18n/validation';
import { formatCurrency, formatDateTime } from '@/common/utils/format';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import { useGetComplaintQuery, useUpdateComplaintMutation } from '../api/complaintsApi';
import { ComplaintAttachment } from '../components/ComplaintAttachment';
import { useComplaintClock } from '../hooks/useComplaintClock';
import {
  getAssigneeRoleLabel,
  getComplaintDesiredResolutionLabel,
  getComplaintPaymentStatusLabel,
  getComplaintResolutionTypeLabel,
  getComplaintSlaLabel,
  getComplaintStatusLabel,
  getComplaintTypeLabel,
} from '../utils/complaintLabels';
import './AdminComplaintsPage.css';

function HandleForm({ complaintId, role }: { complaintId: string; role: 'admin' | 'owner' }) {
  const { language, tx } = useLanguage();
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
    return (
      <Section title={tx('Xử lý khiếu nại', 'Handle complaint')}>
        <Alert
          type="info"
          showIcon
          title={tx('Khiếu nại đã được đóng', 'Complaint closed')}
          description={tx(
            'Bạn có thể xem lại thông tin và lịch sử xử lý.',
            'You can review the complaint details and handling history.',
          )}
        />
      </Section>
    );
  }
  const save = async (draft: boolean) => {
    setValidationError('');
    const values = form.getFieldsValue();
    const parsed = updateComplaintSchema.safeParse({ ...values, isDraft: draft });
    if (!parsed.success) {
      const firstMsg =
        translateValidationMessage(parsed.error.issues[0]?.message, language) ??
        tx('Vui lòng kiểm tra thông tin xử lý', 'Please check the handling details');
      setValidationError(firstMsg);
      form.setFields(
        parsed.error.issues.map((issue) => ({
          name: issue.path[0] as keyof UpdateComplaintInput,
          errors: [translateValidationMessage(issue.message, language) ?? issue.message],
        })),
      );
      return;
    }
    if (
      item.booking &&
      parsed.data.refundAmount &&
      parsed.data.refundAmount > item.booking.totalPrice
    ) {
      const msg = tx(
        'Số tiền hoàn không được vượt quá giá trị đơn.',
        'Refund amount cannot exceed the booking total.',
      );
      form.setFields([{ name: 'refundAmount', errors: [msg] }]);
      setValidationError(msg);
      return;
    }
    if (
      !draft &&
      parsed.data.status === 'RESOLVED' &&
      parsed.data.resolutionType === 'FULL_REFUND' &&
      item.booking &&
      parsed.data.refundAmount !== item.booking.totalPrice
    ) {
      const msg = tx(
        'Hoàn tiền toàn phần phải bằng tổng tiền đơn đặt.',
        'Full refund must equal the booking total.',
      );
      form.setFields([{ name: 'refundAmount', errors: [msg] }]);
      setValidationError(msg);
      return;
    }
    try {
      await update({ role, id: complaintId, input: parsed.data }).unwrap();
      void message.success(
        draft
          ? tx('Đã lưu nháp', 'Draft saved')
          : tx('Đã cập nhật khiếu nại', 'Complaint updated'),
      );
    } catch (error) {
      void message.error(getErrorMessage(error, language));
    }
  };
  return (
    <Section title={tx('Xử lý khiếu nại', 'Handle complaint')}>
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
        <Form.Item name="assigneeId" label={tx('Người phụ trách', 'Assignee')}>
          <Select
            allowClear
            placeholder={tx('Chọn người phụ trách', 'Select assignee')}
            options={item.assigneeOptions.map((p) => ({
              value: p.id,
              label: `${p.fullName} (${getAssigneeRoleLabel(p.roleLabel, language)})`,
            }))}
          />
        </Form.Item>
        <Form.Item name="status" label={tx('Chuyển trạng thái', 'Change status')}>
          <Select
            placeholder={tx('Chọn trạng thái', 'Select status')}
            options={COMPLAINT_TRANSITIONS[item.status].map((value) => ({
              value,
              label: getComplaintStatusLabel(value, language),
            }))}
          />
        </Form.Item>
        {status === 'RESOLVED' && (
          <>
            <Form.Item name="resolutionType" label={tx('Hình thức giải quyết', 'Resolution type')}>
              <Select
                options={COMPLAINT_RESOLUTION_TYPES.map((value) => ({
                  value,
                  label: getComplaintResolutionTypeLabel(value, language),
                }))}
              />
            </Form.Item>
            {(resolution === 'FULL_REFUND' || resolution === 'PARTIAL_REFUND') && (
              <>
                <Form.Item name="refundAmount" label={tx('Số tiền hoàn', 'Refund amount')}>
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
                  title={tx(
                    'Số tiền hoàn cần được xử lý thủ công',
                    'Refund must be processed manually',
                  )}
                  description={tx(
                    'Xác nhận khiếu nại chỉ ghi nhận yêu cầu hoàn tiền, không tự chuyển tiền.',
                    'Confirming this complaint records the refund request only and does not transfer funds automatically.',
                  )}
                />
              </>
            )}
          </>
        )}
        {status === 'REJECTED' && (
          <Form.Item name="rejectReason" label={tx('Lý do từ chối', 'Rejection reason')}>
            <Input.TextArea rows={3} maxLength={2000} showCount />
          </Form.Item>
        )}
        <Form.Item name="adminResponse" label={tx('Phản hồi gửi khách', 'Response to customer')}>
          <Input.TextArea rows={4} maxLength={2000} showCount />
        </Form.Item>
        <Form.Item name="internalNote" label={tx('Ghi chú nội bộ', 'Internal note')}>
          <Input.TextArea rows={3} maxLength={2000} showCount />
        </Form.Item>
        {validationError && <Alert type="error" showIcon title={validationError} />}
        <div className="complaint-actions">
          <Button loading={state.isLoading} onClick={() => void save(true)}>
            {tx('Lưu nháp', 'Save draft')}
          </Button>
          <Button
            type="primary"
            loading={state.isLoading}
            disabled={COMPLAINT_TRANSITIONS[item.status].length === 0}
            onClick={() => void save(false)}
          >
            {tx('Xác nhận & gửi khách', 'Confirm & notify customer')}
          </Button>
        </div>
      </Form>
    </Section>
  );
}

export default function ComplaintDetailPage() {
  const { language, tx } = useLanguage();
  const now = useComplaintClock();
  const { id = '' } = useParams();
  const role = useLocation().pathname.startsWith('/owner') ? 'owner' : 'admin';
  const result = useGetComplaintQuery({ id, role }, { skip: !id });
  useDocumentTitle(tx('Chi tiết khiếu nại', 'Complaint details'));
  if (result.isLoading) return <Skeleton active />;
  if (result.isError || !result.data)
    return (
      <Alert
        type="error"
        showIcon
        title={getErrorMessage(result.error, language)}
        action={<Button onClick={() => void result.refetch()}>{tx('Thử lại', 'Retry')}</Button>}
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
      <Link to={`/${role}/complaints`}>
        {tx('← Quay lại danh sách', '← Back to list')}
      </Link>
      <PageHeader
        title={tx(`Khiếu nại ${item.code}`, `Complaint ${item.code}`)}
        description={`${getComplaintTypeLabel(item.type, language)} · ${item.author.fullName} · ${formatDateTime(item.createdAt)}`}
        extra={<Tag>{getComplaintStatusLabel(item.status, language)}</Tag>}
      />
      <Steps
        size="small"
        current={step}
        items={[
          { title: tx('Mới gửi', 'Submitted') },
          { title: tx('Đang xử lý', 'In progress') },
          {
            title:
              item.status === 'REJECTED'
                ? tx('Từ chối', 'Rejected')
                : tx('Đã giải quyết', 'Resolved'),
          },
        ]}
      />
      <div className="complaint-detail-grid">
        <div className="complaint-detail-column">
          <Section title={tx('Nội dung khiếu nại', 'Complaint content')}>
            <p>
              <strong>{item.title || getComplaintTypeLabel(item.type, language)}</strong>
            </p>
            <p>{item.content}</p>
            <p>
              {tx('Mong muốn:', 'Desired resolution:')}{' '}
              {getComplaintDesiredResolutionLabel(item.desiredResolution, language)}
            </p>
            {item.requestedAmount != null && (
              <p>
                {tx('Số tiền đề nghị:', 'Requested amount:')}{' '}
                {formatCurrency(item.requestedAmount)}
              </p>
            )}
            {item.contactPhone && (
              <p>
                {tx('Liên hệ:', 'Contact:')} {item.contactPhone}
              </p>
            )}
            <div className="complaint-attachments">
              {item.attachments.map((file) => (
                <ComplaintAttachment key={file.id} {...file} />
              ))}
            </div>
          </Section>
          <Section title={tx('Đơn liên quan', 'Related booking')}>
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
                  {formatCurrency(item.booking.totalPrice)} ·{' '}
                  {getComplaintPaymentStatusLabel(item.booking.paymentStatusLabel, language)}
                </p>
              </>
            ) : (
              <p>{tx('Không có đơn liên quan.', 'No related booking.')}</p>
            )}
          </Section>
          <Section title={tx('Lịch sử xử lý', 'Handling history')}>
            <Timeline
              items={item.events.map((event) => ({
                children: (
                  <>
                    <strong>{event.actorName ?? tx('Hệ thống', 'System')}</strong> ·{' '}
                    {formatDateTime(event.createdAt)}
                    <p>{event.message}</p>
                  </>
                ),
              }))}
            />
          </Section>
        </div>
        <div className="complaint-detail-column">
          <Section title={tx('Thời hạn xử lý', 'SLA deadlines')}>
            <p className={sla.isOverdue ? 'complaint-overdue' : ''}>
              {getComplaintSlaLabel(sla, item.status, language)}
            </p>
            <p>
              {tx('Phản hồi đầu tiên:', 'First response due:')}{' '}
              {formatDateTime(item.firstResponseDueAt)}
            </p>
            <p>
              {tx('Giải quyết:', 'Resolution due:')} {formatDateTime(item.dueAt)}
            </p>
          </Section>
          <HandleForm key={`${item.id}-${item.updatedAt}`} complaintId={id} role={role} />
        </div>
      </div>
    </div>
  );
}
