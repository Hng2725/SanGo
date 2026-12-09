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
  Popconfirm,
  Row,
  Select,
  Table,
  Typography,
} from 'antd';
import { ArrowLeftOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  formatMinute,
  createMaintenanceSchema,
  isApiErrorBody,
  toVnParts,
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
} from '../api/maintenanceApi';

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => ({
  value: i * 60,
  label: formatMinute(i * 60),
}));

export const CourtMaintenancePage: React.FC = () => {
  const navigate = useNavigate();
  const { courtId = '' } = useParams<{ courtId: string }>();
  const { message } = App.useApp();
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Lịch bảo trì sân – SanGo', 'Court maintenance – SanGo'));

  const { data: blocks = [], isLoading, isError, refetch } = useListCourtMaintenanceQuery(courtId);
  const [createMaintenance, { isLoading: isCreating }] = useCreateCourtMaintenanceMutation();
  const [deleteMaintenance, { isLoading: isDeleting, originalArgs: deletingId }] =
    useDeleteCourtMaintenanceMutation();

  const [date, setDate] = useState<dayjs.Dayjs | null>(() =>
    dayjs(toVnParts(new Date()).dateStr).add(1, 'day'),
  );
  const [endDate, setEndDate] = useState<dayjs.Dayjs | null>(() =>
    dayjs(toVnParts(new Date()).dateStr).add(1, 'day'),
  );
  const [startMinute, setStartMinute] = useState<number>(480); // 08:00
  const [endMinute, setEndMinute] = useState<number>(720); // 12:00
  const [reason, setReason] = useState<string>('');
  const [conflictedCodes, setConflictedCodes] = useState<string[] | null>(null);
  const [conflictMessage, setConflictMessage] = useState('');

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

  const handleCreate = async () => {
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
    });
    if (!parsed.success) {
      const issueMessage = parsed.error.issues[0].message;
      message.error(translateValidationMessage(issueMessage, language) ?? issueMessage);
      return;
    }

    setConflictedCodes(null);
    try {
      await createMaintenance({
        courtId,
        body: parsed.data,
      }).unwrap();

      message.success(tx('Đã tạo lịch bảo trì thành công', 'Maintenance block created successfully'));
      setReason('');
    } catch (err: unknown) {
      const body = isApiErrorBody(err)
        ? err
        : typeof err === 'object' && err !== null && 'data' in err && isApiErrorBody(err.data)
          ? err.data
          : undefined;
      if (body?.code === 'MAINTENANCE_CONFLICT') {
        const details = body.details;
        const bookingCodes =
          typeof details === 'object' &&
          details !== null &&
          'bookingCodes' in details &&
          Array.isArray(details.bookingCodes)
            ? details.bookingCodes.filter((code): code is string => typeof code === 'string')
            : [];
        setConflictedCodes(bookingCodes);
        setConflictMessage(body.message);
      } else {
        message.error(getErrorMessage(err, language));
      }
    }
  };

  const handleDelete = async (id: string) => {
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
      render: (_: unknown, record: MaintenanceDto) => (
        <Popconfirm
          title={tx('Xác nhận mở lại sân', 'Confirm reopening court')}
          description={tx(
            'Bạn có chắc chắn muốn hủy khóa lịch bảo trì này?',
            'Are you sure you want to remove this maintenance block?',
          )}
          onConfirm={() => handleDelete(record.id)}
          okText={tx('Hủy bảo trì', 'Remove maintenance')}
          cancelText={tx('Đóng', 'Close')}
          okButtonProps={{ danger: true }}
        >
          <Button
            type="text"
            danger
            icon={<DeleteOutlined />}
            loading={isDeleting && deletingId === record.id}
            disabled={isDeleting && deletingId !== record.id}
          >
            {tx('Xóa', 'Delete')}
          </Button>
        </Popconfirm>
      ),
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
            {conflictedCodes !== null && (
              <Alert
                type="error"
                showIcon
                style={{ marginBottom: 16 }}
                title={
                  language === 'en'
                    ? getErrorCodeEnMessage('MAINTENANCE_CONFLICT')
                    : conflictMessage
                }
                description={
                  <div>
                    {conflictedCodes.length > 0 ? (
                      <>
                        {tx('Các mã đơn bị trùng:', 'Conflicting booking codes:')}{' '}
                        <strong>{conflictedCodes.join(', ')}</strong>.{' '}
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
                onClick={handleCreate}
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
                scroll={{ x: 480 }}
                size="middle"
              />
            )}
          </Card>
        </Col>
      </Row>
    </div>
  );
};

export default CourtMaintenancePage;
