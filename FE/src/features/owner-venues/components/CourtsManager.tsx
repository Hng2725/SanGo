import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  App,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import {
  CalendarOutlined,
  DeleteOutlined,
  DollarOutlined,
  EditOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import {
  createCourtSchema,
  SPORTS,
  type CourtDto,
  type Sport,
} from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { getSportLabel } from '@/common/i18n/labels';
import { getErrorMessage } from '@/common/api/errors';
import { translateValidationMessage } from '@/common/i18n/validation';
import { formatCurrency } from '@/common/utils/format';
import { StatusDot } from '@/components/feedback/StatusDot';
import {
  useCreateCourtMutation,
  useDeleteCourtMutation,
  useUpdateCourtMutation,
} from '../api/ownerVenueApi';

export interface CourtsManagerProps {
  venueId: string;
  courts: CourtDto[];
}

export const CourtsManager: React.FC<CourtsManagerProps> = ({ venueId, courts }) => {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const { language, tx } = useLanguage();
  const [createCourt, { isLoading: isCreating }] = useCreateCourtMutation();
  const [updateCourt, { isLoading: isUpdating }] = useUpdateCourtMutation();
  const [deleteCourt, { isLoading: isDeleting }] = useDeleteCourtMutation();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCourt, setEditingCourt] = useState<CourtDto | null>(null);
  const [togglingCourtId, setTogglingCourtId] = useState<string | null>(null);
  const [deletingCourtId, setDeletingCourtId] = useState<string | null>(null);

  const [courtName, setCourtName] = useState('');
  const [sport, setSport] = useState<Sport>('FOOTBALL');
  const [basePrice, setBasePrice] = useState<number | null>(150_000);
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; basePricePerHour?: string }>({});

  const openAddModal = () => {
    setEditingCourt(null);
    setCourtName('');
    setSport('FOOTBALL');
    setBasePrice(150_000);
    setFieldErrors({});
    setModalOpen(true);
  };

  const openEditModal = (court: CourtDto) => {
    setEditingCourt(court);
    setCourtName(court.name);
    setSport(court.sport);
    setBasePrice(court.basePricePerHour);
    setFieldErrors({});
    setModalOpen(true);
  };

  const handleSaveModal = async () => {
    const parsed = createCourtSchema.safeParse({
      name: courtName,
      sport,
      basePricePerHour: basePrice ?? NaN,
    });
    if (!parsed.success) {
      const nextErrors: { name?: string; basePricePerHour?: string } = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'name' && !nextErrors.name) {
          nextErrors.name = issue.message;
        } else if (issue.path[0] === 'basePricePerHour' && !nextErrors.basePricePerHour) {
          nextErrors.basePricePerHour = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      message.error(
        translateValidationMessage(parsed.error.issues[0].message, language) ??
          parsed.error.issues[0].message,
      );
      return;
    }

    setFieldErrors({});
    try {
      if (editingCourt) {
        await updateCourt({
          courtId: editingCourt.id,
          venueId,
          body: parsed.data,
        }).unwrap();
        message.success(tx('Đã cập nhật sân con', 'Court updated'));
      } else {
        await createCourt({ venueId, body: parsed.data }).unwrap();
        message.success(tx('Đã thêm sân con mới', 'New court added'));
      }
      setModalOpen(false);
    } catch (error: unknown) {
      message.error(getErrorMessage(error, language));
    }
  };

  const handleToggleActive = async (court: CourtDto, checked: boolean) => {
    setTogglingCourtId(court.id);
    try {
      await updateCourt({
        courtId: court.id,
        venueId,
        body: { isActive: checked },
      }).unwrap();
      message.success(
        checked
          ? tx('Đã bật hoạt động sân', 'Court activated')
          : tx('Đã tạm ngưng hoạt động sân', 'Court deactivated'),
      );
    } catch (error: unknown) {
      message.error(getErrorMessage(error, language));
    } finally {
      setTogglingCourtId(null);
    }
  };

  const handleDeleteCourt = async (courtId: string) => {
    setDeletingCourtId(courtId);
    try {
      await deleteCourt({ courtId, venueId }).unwrap();
      message.success(tx('Đã xóa sân con', 'Court deleted'));
    } catch (error: unknown) {
      message.error(getErrorMessage(error, language));
    } finally {
      setDeletingCourtId(null);
    }
  };

  const columns = [
    {
      title: tx('Tên sân', 'Court name'),
      dataIndex: 'name',
      render: (name: string, record: CourtDto) => (
        <Space orientation="vertical" size={2}>
          <Typography.Text strong>{name}</Typography.Text>
          {!record.isActive && (
            <StatusDot label={tx('Đang tạm ngưng', 'Inactive')} tone="muted" />
          )}
        </Space>
      ),
    },
    {
      title: tx('Môn thể thao', 'Sport'),
      dataIndex: 'sport',
      render: (s: Sport) => <Tag color="blue">{getSportLabel(s, language) || s}</Tag>,
    },
    {
      title: tx('Giá mặc định / giờ', 'Default price / hour'),
      dataIndex: 'basePricePerHour',
      render: (price: number) => formatCurrency(price),
    },
    {
      title: tx('Hoạt động', 'Active'),
      dataIndex: 'isActive',
      render: (active: boolean, record: CourtDto) => (
        <Switch
          checked={active}
          onChange={(checked) => handleToggleActive(record, checked)}
          loading={togglingCourtId === record.id}
          disabled={togglingCourtId !== null && togglingCourtId !== record.id}
          aria-label={tx(
            `Trạng thái hoạt động của ${record.name}`,
            `Active status of ${record.name}`,
          )}
        />
      ),
    },
    {
      title: tx('Thao tác & Cấu hình', 'Actions & settings'),
      key: 'actions',
      render: (_: unknown, record: CourtDto) => (
        <Space size="middle" wrap>
          <Button
            size="small"
            icon={<EditOutlined />}
            onClick={() => openEditModal(record)}
          >
            {tx('Sửa', 'Edit')}
          </Button>

          <Button
            size="small"
            icon={<DollarOutlined />}
            onClick={() =>
              navigate(
                `/owner/courts/${record.id}/pricing?venueId=${encodeURIComponent(venueId)}`,
                { viewTransition: true },
              )
            }
          >
            {tx('Bảng giá', 'Pricing')}
          </Button>

          <Button
            size="small"
            icon={<CalendarOutlined />}
            onClick={() =>
              navigate(`/owner/courts/${record.id}/maintenance`, { viewTransition: true })
            }
          >
            {tx('Bảo trì', 'Maintenance')}
          </Button>

          <Popconfirm
            title={tx('Xác nhận xóa sân', 'Confirm court deletion')}
            description={tx(
              'Nếu sân đã có đơn đặt trước đó, sân sẽ được chuyển sang trạng thái ngưng hoạt động thay vì xóa hoàn toàn.',
              'If this court has existing bookings, it will be deactivated instead of permanently deleted.',
            )}
            onConfirm={() => handleDeleteCourt(record.id)}
            okText={tx('Xóa', 'Delete')}
            cancelText={tx('Hủy', 'Cancel')}
            okButtonProps={{ danger: true }}
          >
            <Button
              size="small"
              type="text"
              danger
              icon={<DeleteOutlined />}
              aria-label={tx(`Xóa ${record.name}`, `Delete ${record.name}`)}
              loading={isDeleting && deletingCourtId === record.id}
              disabled={isDeleting && deletingCourtId !== record.id}
            />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <Card
      title={tx('Danh sách sân con', 'Courts')}
      variant="borderless"
      extra={
        <Button type="primary" icon={<PlusOutlined />} onClick={openAddModal}>
          {tx('Thêm sân con', 'Add court')}
        </Button>
      }
    >
      <Table
        dataSource={courts}
        columns={columns}
        rowKey="id"
        pagination={false}
        scroll={{ x: 760 }}
        locale={{
          emptyText: tx('Chưa có sân con nào trong cụm này', 'No courts in this venue yet'),
        }}
      />

      <Modal
        title={
          editingCourt
            ? tx('Chỉnh sửa sân con', 'Edit court')
            : tx('Thêm sân con mới', 'Add new court')
        }
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleSaveModal}
        confirmLoading={isCreating || isUpdating}
        okText={editingCourt ? tx('Lưu', 'Save') : tx('Tạo sân', 'Create court')}
        cancelText={tx('Hủy', 'Cancel')}
      >
        <Form layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item
            label={tx('Tên sân con', 'Court name')}
            required
            validateStatus={fieldErrors.name ? 'error' : ''}
            help={translateValidationMessage(fieldErrors.name, language)}
          >
            <Input
              value={courtName}
              onChange={(e) => {
                setCourtName(e.target.value);
                setFieldErrors((prev) => ({ ...prev, name: undefined }));
              }}
              placeholder={tx('Ví dụ: Sân 5A, Sân VIP 1...', 'e.g. Court 5A, VIP Court 1...')}
            />
          </Form.Item>

          <Form.Item label={tx('Môn thể thao', 'Sport')} required>
            <Select
              value={sport}
              onChange={(val) => setSport(val)}
              options={SPORTS.map((s) => ({ value: s, label: getSportLabel(s, language) }))}
            />
          </Form.Item>

          <Form.Item
            label={tx('Giá mặc định / giờ (₫)', 'Default price / hour (₫)')}
            required
            validateStatus={fieldErrors.basePricePerHour ? 'error' : ''}
            help={translateValidationMessage(fieldErrors.basePricePerHour, language)}
          >
            <InputNumber
              value={basePrice}
              onChange={(val) => {
                setBasePrice(val);
                setFieldErrors((prev) => ({ ...prev, basePricePerHour: undefined }));
              }}
              step={10_000}
              min={10_000}
              max={10_000_000}
              formatter={(val) =>
                val === undefined || val === null
                  ? ''
                  : `${val}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
              }
              parser={(val) => (val ? Number(val.replace(/\./g, '')) : Number.NaN)}
              style={{ width: '100%' }}
            />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
};

export default CourtsManager;
