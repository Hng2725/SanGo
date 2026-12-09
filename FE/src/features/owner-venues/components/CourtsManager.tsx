import React, { useState } from 'react';
import { Link } from 'react-router';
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
  SPORTS,
  type CourtDto,
  type CreateCourtInput,
  type Sport,
} from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { getSportLabel } from '@/common/i18n/labels';
import { formatCurrency } from '@/common/utils/format';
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
  const { message } = App.useApp();
  const { language, tx } = useLanguage();
  const [createCourt, { isLoading: isCreating }] = useCreateCourtMutation();
  const [updateCourt, { isLoading: isUpdating }] = useUpdateCourtMutation();
  const [deleteCourt, { isLoading: isDeleting }] = useDeleteCourtMutation();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCourt, setEditingCourt] = useState<CourtDto | null>(null);

  const [courtName, setCourtName] = useState('');
  const [sport, setSport] = useState<Sport>('FOOTBALL');
  const [basePrice, setBasePrice] = useState<number>(150_000);

  const openAddModal = () => {
    setEditingCourt(null);
    setCourtName('');
    setSport('FOOTBALL');
    setBasePrice(150_000);
    setModalOpen(true);
  };

  const openEditModal = (court: CourtDto) => {
    setEditingCourt(court);
    setCourtName(court.name);
    setSport(court.sport);
    setBasePrice(court.basePricePerHour);
    setModalOpen(true);
  };

  const handleSaveModal = async () => {
    if (!courtName.trim()) {
      message.error(tx('Vui lòng nhập tên sân con', 'Please enter a court name'));
      return;
    }

    try {
      if (editingCourt) {
        await updateCourt({
          courtId: editingCourt.id,
          venueId,
          body: {
            name: courtName.trim(),
            sport,
            basePricePerHour: basePrice,
          },
        }).unwrap();
        message.success(tx('Đã cập nhật sân con', 'Court updated'));
      } else {
        const payload: CreateCourtInput = {
          name: courtName.trim(),
          sport,
          basePricePerHour: basePrice,
        };
        await createCourt({ venueId, body: payload }).unwrap();
        message.success(tx('Đã thêm sân con mới', 'New court added'));
      }
      setModalOpen(false);
    } catch {
      message.error(
        tx(
          'Thao tác không thành công. Kiểm tra lại thông tin.',
          'Action failed. Please check the information and try again.',
        ),
      );
    }
  };

  const handleToggleActive = async (court: CourtDto, checked: boolean) => {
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
    } catch {
      message.error(
        tx('Không thể đổi trạng thái hoạt động của sân', 'Could not update court status'),
      );
    }
  };

  const handleDeleteCourt = async (courtId: string) => {
    try {
      await deleteCourt({ courtId, venueId }).unwrap();
      message.success(tx('Đã xóa sân con', 'Court deleted'));
    } catch {
      message.error(tx('Không thể xóa sân con', 'Could not delete court'));
    }
  };

  const columns = [
    {
      title: tx('Tên sân', 'Court name'),
      dataIndex: 'name',
      render: (name: string, record: CourtDto) => (
        <Space orientation="vertical" size={2}>
          <Typography.Text strong>{name}</Typography.Text>
          {!record.isActive && <Tag color="default">{tx('Đang tạm ngưng', 'Inactive')}</Tag>}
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
          disabled={isUpdating}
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

          <Link to={`/owner/courts/${record.id}/pricing?venueId=${encodeURIComponent(venueId)}`}>
            <Button size="small" icon={<DollarOutlined />}>
              {tx('Bảng giá', 'Pricing')}
            </Button>
          </Link>

          <Link to={`/owner/courts/${record.id}/maintenance`}>
            <Button size="small" icon={<CalendarOutlined />}>
              {tx('Bảo trì', 'Maintenance')}
            </Button>
          </Link>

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
              aria-label={tx('Xóa sân', 'Delete court')}
              loading={isDeleting}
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
          <Form.Item label={tx('Tên sân con', 'Court name')} required>
            <Input
              value={courtName}
              onChange={(e) => setCourtName(e.target.value)}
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

          <Form.Item label={tx('Giá mặc định / giờ (₫)', 'Default price / hour (₫)')} required>
            <InputNumber
              value={basePrice}
              onChange={(val) => setBasePrice(val || 100_000)}
              step={10_000}
              min={10_000}
              max={10_000_000}
              formatter={(val) => `${val}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
              parser={(val) => (val ? Number(val.replace(/\./g, '')) : 0)}
              style={{ width: '100%' }}
            />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
};

export default CourtsManager;
