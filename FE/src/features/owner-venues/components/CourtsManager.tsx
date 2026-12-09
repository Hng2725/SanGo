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
  SPORT_LABELS,
  SPORTS,
  type CourtDto,
  type Sport,
} from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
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
      message.error(parsed.error.issues[0].message);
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
        message.success('Đã cập nhật sân con');
      } else {
        await createCourt({ venueId, body: parsed.data }).unwrap();
        message.success('Đã thêm sân con mới');
      }
      setModalOpen(false);
    } catch (error: unknown) {
      message.error(getErrorMessage(error));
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
      message.success(checked ? 'Đã bật hoạt động sân' : 'Đã tạm ngưng hoạt động sân');
    } catch (error: unknown) {
      message.error(getErrorMessage(error));
    } finally {
      setTogglingCourtId(null);
    }
  };

  const handleDeleteCourt = async (courtId: string) => {
    setDeletingCourtId(courtId);
    try {
      await deleteCourt({ courtId, venueId }).unwrap();
      message.success('Đã xóa sân con');
    } catch (error: unknown) {
      message.error(getErrorMessage(error));
    } finally {
      setDeletingCourtId(null);
    }
  };

  const columns = [
    {
      title: 'Tên sân',
      dataIndex: 'name',
      render: (name: string, record: CourtDto) => (
        <Space orientation="vertical" size={2}>
          <Typography.Text strong>{name}</Typography.Text>
          {!record.isActive && <StatusDot label="Đang tạm ngưng" tone="muted" />}
        </Space>
      ),
    },
    {
      title: 'Môn thể thao',
      dataIndex: 'sport',
      render: (s: Sport) => <Tag color="blue">{SPORT_LABELS[s] || s}</Tag>,
    },
    {
      title: 'Giá mặc định / giờ',
      dataIndex: 'basePricePerHour',
      render: (price: number) => formatCurrency(price),
    },
    {
      title: 'Hoạt động',
      dataIndex: 'isActive',
      render: (active: boolean, record: CourtDto) => (
        <Switch
          checked={active}
          onChange={(checked) => handleToggleActive(record, checked)}
          loading={togglingCourtId === record.id}
          disabled={togglingCourtId !== null && togglingCourtId !== record.id}
          aria-label={`Trạng thái hoạt động của ${record.name}`}
        />
      ),
    },
    {
      title: 'Thao tác & Cấu hình',
      key: 'actions',
      render: (_: unknown, record: CourtDto) => (
        <Space size="middle" wrap>
          <Button
            size="small"
            icon={<EditOutlined />}
            onClick={() => openEditModal(record)}
          >
            Sửa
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
            Bảng giá
          </Button>

          <Button
            size="small"
            icon={<CalendarOutlined />}
            onClick={() =>
              navigate(`/owner/courts/${record.id}/maintenance`, { viewTransition: true })
            }
          >
            Bảo trì
          </Button>

          <Popconfirm
            title="Xác nhận xóa sân"
            description="Nếu sân đã có đơn đặt trước đó, sân sẽ được chuyển sang trạng thái ngưng hoạt động thay vì xóa hoàn toàn."
            onConfirm={() => handleDeleteCourt(record.id)}
            okText="Xóa"
            cancelText="Hủy"
            okButtonProps={{ danger: true }}
          >
            <Button
              size="small"
              type="text"
              danger
              icon={<DeleteOutlined />}
              aria-label={`Xóa ${record.name}`}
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
      title="Danh sách sân con"
      variant="borderless"
      extra={
        <Button type="primary" icon={<PlusOutlined />} onClick={openAddModal}>
          Thêm sân con
        </Button>
      }
    >
      <Table
        dataSource={courts}
        columns={columns}
        rowKey="id"
        pagination={false}
        scroll={{ x: 760 }}
        locale={{ emptyText: 'Chưa có sân con nào trong cụm này' }}
      />

      <Modal
        title={editingCourt ? 'Chỉnh sửa sân con' : 'Thêm sân con mới'}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleSaveModal}
        confirmLoading={isCreating || isUpdating}
        okText={editingCourt ? 'Lưu' : 'Tạo sân'}
        cancelText="Hủy"
      >
        <Form layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item
            label="Tên sân con"
            required
            validateStatus={fieldErrors.name ? 'error' : ''}
            help={fieldErrors.name}
          >
            <Input
              value={courtName}
              onChange={(e) => {
                setCourtName(e.target.value);
                setFieldErrors((prev) => ({ ...prev, name: undefined }));
              }}
              placeholder="Ví dụ: Sân 5A, Sân VIP 1..."
            />
          </Form.Item>

          <Form.Item label="Môn thể thao" required>
            <Select
              value={sport}
              onChange={(val) => setSport(val)}
              options={SPORTS.map((s) => ({ value: s, label: SPORT_LABELS[s] }))}
            />
          </Form.Item>

          <Form.Item
            label="Giá mặc định / giờ (₫)"
            required
            validateStatus={fieldErrors.basePricePerHour ? 'error' : ''}
            help={fieldErrors.basePricePerHour}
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
