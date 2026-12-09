import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Form,
  Input,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Table,
  Typography,
} from 'antd';
import { ArrowLeftOutlined, DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  formatMinute,
  createMaintenanceSchema,
  isApiErrorBody,
  toVnParts,
  updateMaintenanceSchema,
  vnDateMinuteToUtc,
  type MaintenanceDto,
} from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { getErrorCodeEnMessage } from '@/common/i18n/labels';
import { translateValidationMessage } from '@/common/i18n/validation';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { getErrorMessage } from '@/common/api/errors';
import { formatDateTime } from '@/common/utils/format';
import { FullPageSpinner } from '@/components/feedback/FullPageSpinner';
import { PageHeader } from '@/components/layout/PageHeader';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import {
  useCreateCourtMaintenanceMutation,
  useDeleteCourtMaintenanceMutation,
  useListCourtMaintenanceQuery,
  useUpdateMaintenanceMutation,
} from '../api/maintenanceApi';

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => ({
  value: i * 60,
  label: formatMinute(i * 60),
}));

interface MaintenanceConflictState {
  message: string;
  bookingCodes: string[];
  hasActiveHold: boolean;
  holdExpiresAt: string | null;
  overrideRejected: boolean;
}

function parseMaintenanceConflict(
  err: unknown,
  overrideAttempted: boolean,
): MaintenanceConflictState | null {
  const body = isApiErrorBody(err)
    ? err
    : typeof err === 'object' && err !== null && 'data' in err && isApiErrorBody(err.data)
      ? err.data
      : undefined;

  if (body?.code !== 'MAINTENANCE_CONFLICT') {
    return null;
  }

  const details =
    typeof body.details === 'object' && body.details !== null ? body.details : null;

  const bookingCodes =
    details && 'bookingCodes' in details && Array.isArray(details.bookingCodes)
      ? details.bookingCodes.filter((code): code is string => typeof code === 'string')
      : [];

  const hasActiveHold =
    details !== null && 'hasActiveHold' in details && details.hasActiveHold === true;

  const holdExpiresAt =
    details !== null &&
    'holdExpiresAt' in details &&
    typeof details.holdExpiresAt === 'string'
      ? details.holdExpiresAt
      : null;

  return {
    message: body.message,
    bookingCodes,
    hasActiveHold,
    holdExpiresAt,
    overrideRejected: overrideAttempted,
  };
}

interface MaintenanceConflictAlertProps {
  conflict: MaintenanceConflictState;
  isSubmitting: boolean;
  onOverrideHolds: () => void;
}

function MaintenanceConflictAlert({
  conflict,
  isSubmitting,
  onOverrideHolds,
}: MaintenanceConflictAlertProps) {
  const { language, tx } = useLanguage();
  const canOverrideHold =
    conflict.hasActiveHold &&
    conflict.bookingCodes.length === 0 &&
    !conflict.overrideRejected;

  if (canOverrideHold) {
    return (
      <Alert
        type="warning"
        showIcon
        style={{ marginBottom: 16 }}
        title={tx(
          'Đang có khách hàng tạm giữ chỗ trong khung giờ này',
          'A customer is temporarily holding this time slot',
        )}
        description={
          <Space orientation="vertical" size={8} style={{ width: '100%' }}>
            <div>
              {tx(
                'Khách hàng đang giữ chỗ tạm và chưa hoàn tất đặt sân. ',
                'A customer is temporarily holding this slot and has not completed checkout. ',
              )}
              {conflict.holdExpiresAt
                ? tx(
                    `Lượt giữ chỗ sẽ hết hạn lúc ${formatDateTime(conflict.holdExpiresAt)}. `,
                    `This temporary hold expires at ${formatDateTime(conflict.holdExpiresAt)}. `,
                  )
                : null}
              {tx(
                'Bạn có thể chờ hết hạn hoặc ghi đè để khóa lịch bảo trì ngay.',
                'You can wait for it to expire or override it to lock maintenance now.',
              )}
            </div>
            <div>
              <Button
                danger
                size="small"
                loading={isSubmitting}
                onClick={onOverrideHolds}
              >
                {tx('Ghi đè giữ chỗ tạm & khóa bảo trì', 'Override temporary hold & lock')}
              </Button>
            </div>
          </Space>
        }
      />
    );
  }

  return (
    <Alert
      type="error"
      showIcon
      style={{ marginBottom: 16 }}
      title={
        language === 'en'
          ? getErrorCodeEnMessage('MAINTENANCE_CONFLICT')
          : conflict.message
      }
      description={
        <div>
          {conflict.bookingCodes.length > 0 ? (
            <>
              {tx('Các mã đơn bị trùng:', 'Conflicting booking codes:')}{' '}
              <strong>{conflict.bookingCodes.join(', ')}</strong>.{' '}
            </>
          ) : (
            tx(
              'Có khách đang giữ chỗ trong khung giờ này. ',
              'A customer is currently holding a slot during this window. ',
            )
          )}
          {tx(
            'Vui lòng liên hệ khách hàng hoặc chọn khung giờ khác.',
            'Please contact the customer or choose another time window.',
          )}
        </div>
      }
    />
  );
}

export const CourtMaintenancePage: React.FC = () => {
  const navigate = useNavigate();
  const { courtId = '' } = useParams<{ courtId: string }>();
  const { message } = App.useApp();
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Lịch bảo trì sân – SanGo', 'Court maintenance – SanGo'));

  const { data: blocks = [], isLoading, isError, refetch } = useListCourtMaintenanceQuery(courtId);
  const [createMaintenance, { isLoading: isCreating }] = useCreateCourtMaintenanceMutation();
  const [updateMaintenance, { isLoading: isUpdating }] = useUpdateMaintenanceMutation();
  const [deleteMaintenance, { isLoading: isDeleting, originalArgs: deletingId }] =
    useDeleteCourtMaintenanceMutation();

  const [renderedAt] = useState(() => Date.now());
  const [date, setDate] = useState<dayjs.Dayjs | null>(() =>
    dayjs(toVnParts(new Date()).dateStr).add(1, 'day'),
  );
  const [endDate, setEndDate] = useState<dayjs.Dayjs | null>(() =>
    dayjs(toVnParts(new Date()).dateStr).add(1, 'day'),
  );
  const [startMinute, setStartMinute] = useState<number>(480); // 08:00
  const [endMinute, setEndMinute] = useState<number>(720); // 12:00
  const [reason, setReason] = useState<string>('');
  const [createConflict, setCreateConflict] = useState<MaintenanceConflictState | null>(null);

  const [editingBlock, setEditingBlock] = useState<MaintenanceDto | null>(null);
  const [editDate, setEditDate] = useState<dayjs.Dayjs | null>(null);
  const [editEndDate, setEditEndDate] = useState<dayjs.Dayjs | null>(null);
  const [editStartMinute, setEditStartMinute] = useState<number>(480);
  const [editEndMinute, setEditEndMinute] = useState<number>(720);
  const [editReason, setEditReason] = useState<string>('');
  const [editConflict, setEditConflict] = useState<MaintenanceConflictState | null>(null);
  const [editErrorMessage, setEditErrorMessage] = useState<string | null>(null);

  if (isLoading) {
    return <FullPageSpinner />;
  }
  if (isError) {
    return (
      <ErrorState
        title={tx('Không tải được lịch bảo trì', 'Could not load maintenance schedule')}
        description={tx(
          'Hãy thử tải lại danh sách trước khi tạo lịch mới.',
          'Please try reloading the list before creating a new block.',
        )}
        actions={<Button onClick={() => refetch()}>{tx('Thử lại', 'Try again')}</Button>}
      />
    );
  }

  const submitCreateMaintenance = async (overrideHolds = false) => {
    if (!date || !endDate) {
      message.error(tx('Vui lòng chọn ngày bắt đầu và kết thúc bảo trì', 'Please select start and end dates'));
      return;
    }

    const startDateStr = date.format('YYYY-MM-DD');
    const endDateStr = endDate.format('YYYY-MM-DD');
    const startAtDate = vnDateMinuteToUtc(startDateStr, startMinute);
    const endAtDate = vnDateMinuteToUtc(endDateStr, endMinute);

    if (endAtDate.getTime() <= startAtDate.getTime()) {
      message.error(tx('Thời gian kết thúc phải sau thời gian bắt đầu', 'End time must be after start time'));
      return;
    }

    const startAt = startAtDate.toISOString();
    const endAt = endAtDate.toISOString();
    const parsed = createMaintenanceSchema.safeParse({
      startAt,
      endAt,
      reason: reason.trim() || undefined,
      ...(overrideHolds ? { overrideHolds: true } : {}),
    });
    if (!parsed.success) {
      const issueMessage = parsed.error.issues[0].message;
      message.error(translateValidationMessage(issueMessage, language) ?? issueMessage);
      return;
    }

    setCreateConflict(null);
    try {
      await createMaintenance({
        courtId,
        body: parsed.data,
      }).unwrap();

      message.success(tx('Đã tạo lịch bảo trì thành công', 'Maintenance block created successfully'));
      setReason('');
    } catch (err: unknown) {
      const parsedConflict = parseMaintenanceConflict(err, overrideHolds);
      if (parsedConflict) {
        setCreateConflict(parsedConflict);
      } else {
        message.error(getErrorMessage(err, language));
      }
    }
  };

  const openEditModal = (block: MaintenanceDto) => {
    const startParts = toVnParts(new Date(block.startAt));
    const endParts = toVnParts(new Date(block.endAt));
    setEditingBlock(block);
    setEditDate(dayjs(startParts.dateStr));
    setEditEndDate(dayjs(endParts.dateStr));
    setEditStartMinute(startParts.minuteOfDay);
    setEditEndMinute(endParts.minuteOfDay);
    setEditReason(block.reason ?? '');
    setEditConflict(null);
    setEditErrorMessage(null);
  };

  const closeEditModal = () => {
    setEditingBlock(null);
    setEditConflict(null);
    setEditErrorMessage(null);
  };

  const submitUpdateMaintenance = async (overrideHolds = false) => {
    if (!editingBlock) return;
    if (!editDate || !editEndDate) {
      setEditErrorMessage(
        tx('Vui lòng chọn ngày bắt đầu và kết thúc bảo trì', 'Please select start and end dates'),
      );
      return;
    }

    const startAtDate = vnDateMinuteToUtc(editDate.format('YYYY-MM-DD'), editStartMinute);
    const endAtDate = vnDateMinuteToUtc(editEndDate.format('YYYY-MM-DD'), editEndMinute);

    if (endAtDate.getTime() <= startAtDate.getTime()) {
      setEditErrorMessage(
        tx('Thời gian kết thúc phải sau thời gian bắt đầu', 'End time must be after start time'),
      );
      return;
    }

    const parsed = updateMaintenanceSchema.safeParse({
      startAt: startAtDate.toISOString(),
      endAt: endAtDate.toISOString(),
      reason: editReason.trim() || null,
      ...(overrideHolds ? { overrideHolds: true } : {}),
    });
    if (!parsed.success) {
      const issueMessage = parsed.error.issues[0]?.message;
      setEditErrorMessage(
        translateValidationMessage(issueMessage, language) ??
          issueMessage ??
          tx('Dữ liệu lịch bảo trì không hợp lệ', 'Invalid maintenance schedule'),
      );
      return;
    }

    setEditConflict(null);
    setEditErrorMessage(null);
    try {
      await updateMaintenance({
        id: editingBlock.id,
        body: parsed.data,
      }).unwrap();
      message.success(tx('Đã cập nhật lịch bảo trì', 'Maintenance block updated'));
      closeEditModal();
    } catch (err: unknown) {
      const parsedConflict = parseMaintenanceConflict(err, overrideHolds);
      if (parsedConflict) {
        setEditConflict(parsedConflict);
      } else {
        setEditErrorMessage(getErrorMessage(err, language));
      }
    }
  };

  const removeMaintenance = async (id: string) => {
    try {
      await deleteMaintenance(id).unwrap();
      message.success(tx('Đã xóa lịch bảo trì', 'Maintenance block removed'));
    } catch (err: unknown) {
      message.error(getErrorMessage(err, language));
    }
  };

  const columns = [
    {
      title: tx('Thời gian bắt đầu', 'Start time'),
      dataIndex: 'startAt',
      render: (val: string) => formatDateTime(val),
    },
    {
      title: tx('Thời gian kết thúc', 'End time'),
      dataIndex: 'endAt',
      render: (val: string) => formatDateTime(val),
    },
    {
      title: tx('Lý do', 'Reason'),
      dataIndex: 'reason',
      render: (val: string | null) =>
        val || <Typography.Text type="secondary">{tx('Không ghi chú', 'No note')}</Typography.Text>,
    },
    {
      title: tx('Hành động', 'Actions'),
      key: 'actions',
      render: (_: unknown, record: MaintenanceDto) => {
        const isUpcoming = Date.parse(record.endAt) > renderedAt;
        return (
          <Space orientation="horizontal" size="small">
            {isUpcoming && (
              <Button
                type="text"
                icon={<EditOutlined aria-hidden="true" />}
                onClick={() => openEditModal(record)}
                disabled={isDeleting && deletingId === record.id}
              >
                {tx('Sửa', 'Edit')}
              </Button>
            )}
            <Popconfirm
              title={tx('Xác nhận mở lại sân', 'Confirm reopening court')}
              description={tx(
                'Bạn có chắc chắn muốn hủy khóa lịch bảo trì này?',
                'Are you sure you want to remove this maintenance block?',
              )}
              onConfirm={() => void removeMaintenance(record.id)}
              okText={tx('Hủy bảo trì', 'Remove maintenance')}
              cancelText={tx('Đóng', 'Close')}
              okButtonProps={{ danger: true }}
            >
              <Button
                type="text"
                danger
                icon={<DeleteOutlined aria-hidden="true" />}
                loading={isDeleting && deletingId === record.id}
                disabled={isDeleting && deletingId !== record.id}
              >
                {tx('Xóa', 'Delete')}
              </Button>
            </Popconfirm>
          </Space>
        );
      },
    },
  ];

  return (
    <div style={{ maxWidth: 1000, margin: '0 auto', paddingBottom: 48 }}>
      <PageHeader
        title={tx('Lịch bảo trì sân con', 'Court maintenance schedule')}
        description={tx(
          'Khóa khung giờ sân ngừng phục vụ để sửa chữa, nâng cấp hoặc sự kiện riêng',
          'Block time slots when the court is unavailable for repairs, upgrades, or private events',
        )}
        extra={
          <Button
            icon={<ArrowLeftOutlined />}
            onClick={() => navigate('/owner/venues', { viewTransition: true })}
          >
            {tx('Quay lại danh sách', 'Back to list')}
          </Button>
        }
      />

      <Row gutter={[24, 24]}>
        <Col xs={24} md={10}>
          <Card title={tx('Khóa khung giờ mới', 'New maintenance block')} variant="borderless">
            {createConflict && (
              <MaintenanceConflictAlert
                conflict={createConflict}
                isSubmitting={isCreating}
                onOverrideHolds={() => void submitCreateMaintenance(true)}
              />
            )}

            <Form layout="vertical">
              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item label={tx('Ngày bắt đầu', 'Start date')} required>
                    <DatePicker
                      value={date}
                      onChange={(d) => {
                        setDate(d);
                        if (d && (!endDate || endDate.isBefore(d, 'day'))) {
                          setEndDate(d);
                        }
                      }}
                      format="DD/MM/YYYY"
                      style={{ width: '100%' }}
                      disabledDate={(current) =>
                        current && current < dayjs(toVnParts(new Date()).dateStr)
                      }
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item label={tx('Ngày kết thúc', 'End date')} required>
                    <DatePicker
                      value={endDate}
                      onChange={(d) => setEndDate(d)}
                      format="DD/MM/YYYY"
                      style={{ width: '100%' }}
                      disabledDate={(current) => {
                        const minDate = date ?? dayjs(toVnParts(new Date()).dateStr);
                        return (
                          current &&
                          (current.isBefore(minDate, 'day') ||
                            current.isAfter(minDate.add(30, 'day'), 'day'))
                        );
                      }}
                    />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item label={tx('Giờ bắt đầu', 'Start time')} required>
                    <Select
                      value={startMinute}
                      onChange={setStartMinute}
                      options={HOUR_OPTIONS}
                      style={{ width: '100%' }}
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item label={tx('Giờ kết thúc', 'End time')} required>
                    <Select
                      value={endMinute}
                      onChange={setEndMinute}
                      options={HOUR_OPTIONS}
                      style={{ width: '100%' }}
                    />
                  </Form.Item>
                </Col>
              </Row>

              <Form.Item label={tx('Lý do / Ghi chú (tùy chọn)', 'Reason / Note (optional)')}>
                <Input.TextArea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={tx(
                    'Ví dụ: Thay thảm sân, bảo dưỡng hệ thống đèn...',
                    'e.g. Turf replacement, lighting maintenance...',
                  )}
                  maxLength={200}
                  showCount
                  rows={3}
                />
              </Form.Item>

              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => void submitCreateMaintenance(false)}
                loading={isCreating}
                block
              >
                {tx('Tạo lịch khóa bảo trì', 'Create maintenance block')}
              </Button>
            </Form>
          </Card>
        </Col>

        <Col xs={24} md={14}>
          <Card title={tx('Danh sách bảo trì sắp tới', 'Upcoming maintenance')} variant="borderless">
            {blocks.length === 0 ? (
              <EmptyState
                description={tx(
                  'Sân hiện đang hoạt động bình thường, chưa có lịch bảo trì nào.',
                  'This court is operating normally with no scheduled maintenance.',
                )}
              />
            ) : (
              <Table
                dataSource={blocks}
                columns={columns}
                rowKey="id"
                pagination={false}
                scroll={{ x: 540 }}
                size="middle"
              />
            )}
          </Card>
        </Col>
      </Row>

      <Modal
        title={tx('Cập nhật lịch bảo trì', 'Edit maintenance block')}
        open={editingBlock !== null}
        onCancel={closeEditModal}
        onOk={() => void submitUpdateMaintenance(false)}
        okText={tx('Lưu thay đổi', 'Save changes')}
        cancelText={tx('Đóng', 'Close')}
        confirmLoading={isUpdating}
        destroyOnHidden
      >
        {editConflict && (
          <MaintenanceConflictAlert
            conflict={editConflict}
            isSubmitting={isUpdating}
            onOverrideHolds={() => void submitUpdateMaintenance(true)}
          />
        )}
        {editErrorMessage && (
          <Alert
            type="error"
            showIcon
            title={editErrorMessage}
            style={{ marginBottom: 16 }}
          />
        )}
        <Form layout="vertical">
          <Row gutter={12}>
            <Col xs={24} sm={12}>
              <Form.Item label={tx('Ngày bắt đầu', 'Start date')} required>
                <DatePicker
                  aria-label={tx('Ngày bắt đầu bảo trì', 'Maintenance start date')}
                  value={editDate}
                  onChange={(d) => {
                    setEditDate(d);
                    setEditConflict(null);
                    setEditErrorMessage(null);
                    if (d && (!editEndDate || editEndDate.isBefore(d, 'day'))) {
                      setEditEndDate(d);
                    }
                  }}
                  format="DD/MM/YYYY"
                  style={{ width: '100%' }}
                  disabledDate={(current) =>
                    current && current < dayjs(toVnParts(new Date()).dateStr)
                  }
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item label={tx('Ngày kết thúc', 'End date')} required>
                <DatePicker
                  aria-label={tx('Ngày kết thúc bảo trì', 'Maintenance end date')}
                  value={editEndDate}
                  onChange={(d) => {
                    setEditEndDate(d);
                    setEditConflict(null);
                    setEditErrorMessage(null);
                  }}
                  format="DD/MM/YYYY"
                  style={{ width: '100%' }}
                  disabledDate={(current) => {
                    const minDate = editDate ?? dayjs(toVnParts(new Date()).dateStr);
                    return (
                      current &&
                      (current.isBefore(minDate, 'day') ||
                        current.isAfter(minDate.add(30, 'day'), 'day'))
                    );
                  }}
                />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={12}>
            <Col xs={24} sm={12}>
              <Form.Item label={tx('Giờ bắt đầu', 'Start time')} required>
                <Select
                  aria-label={tx('Giờ bắt đầu bảo trì', 'Maintenance start time')}
                  value={editStartMinute}
                  onChange={(value) => {
                    setEditStartMinute(value);
                    setEditConflict(null);
                    setEditErrorMessage(null);
                  }}
                  options={HOUR_OPTIONS}
                  style={{ width: '100%' }}
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item label={tx('Giờ kết thúc', 'End time')} required>
                <Select
                  aria-label={tx('Giờ kết thúc bảo trì', 'Maintenance end time')}
                  value={editEndMinute}
                  onChange={(value) => {
                    setEditEndMinute(value);
                    setEditConflict(null);
                    setEditErrorMessage(null);
                  }}
                  options={HOUR_OPTIONS}
                  style={{ width: '100%' }}
                />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item label={tx('Lý do / Ghi chú (tùy chọn)', 'Reason / Note (optional)')}>
            <Input.TextArea
              aria-label={tx('Lý do bảo trì', 'Maintenance reason')}
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder={tx(
                'Ví dụ: Thay thảm sân, bảo dưỡng hệ thống đèn...',
                'e.g. Turf replacement, lighting maintenance...',
              )}
              maxLength={200}
              showCount
              rows={3}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default CourtMaintenancePage;
