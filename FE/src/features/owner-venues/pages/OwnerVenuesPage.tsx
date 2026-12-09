import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  ConfigProvider,
  Image,
  Popconfirm,
  Row,
  Space,
  Typography,
  theme,
} from 'antd';
import {
  EditOutlined,
  EyeOutlined,
  PlusOutlined,
  StarOutlined,
  StopOutlined,
} from '@ant-design/icons';
import type { VenueDto } from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { getErrorMessage } from '@/common/api/errors';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { PageHeader } from '@/components/layout/PageHeader';
import { EmptyState } from '@/components/feedback/EmptyState';
import { FullPageSpinner } from '@/components/feedback/FullPageSpinner';
import { StatusDot } from '@/components/feedback/StatusDot';
import {
  useHideOwnerVenueMutation,
  useListOwnerVenuesQuery,
  useReopenOwnerVenueMutation,
} from '../api/ownerVenueApi';
import { VENUE_PLACEHOLDER_IMAGE } from '../constants/venueDisplay';
import { OwnerVenuePreviewModal } from '../components/OwnerVenuePreviewModal';

export const OwnerVenuesPage: React.FC = () => {
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Quản lý cụm sân – SanGo', 'Manage venues – SanGo'));
  const navigate = useNavigate();
  const { message } = App.useApp();
  const { token } = theme.useToken();

  const { data: venues = [], isLoading, isError, error, refetch } = useListOwnerVenuesQuery();
  const [hideVenue, { isLoading: isHiding, originalArgs: hidingVenueId }] =
    useHideOwnerVenueMutation();
  const [reopenVenue, { isLoading: isReopening, originalArgs: reopeningVenueId }] =
    useReopenOwnerVenueMutation();
  const [previewVenueId, setPreviewVenueId] = useState<string | null>(null);

  if (isLoading) {
    return <FullPageSpinner />;
  }

  const handleHideVenue = async (venueId: string) => {
    try {
      await hideVenue(venueId).unwrap();
      message.success(
        tx(
          'Đã ẩn cụm sân khỏi kết quả tìm kiếm công khai',
          'Venue hidden from public search results',
        ),
      );
    } catch (err: unknown) {
      message.error(getErrorMessage(err, language));
    }
  };

  const handleReopenVenue = async (venueId: string) => {
    try {
      await reopenVenue(venueId).unwrap();
      message.success(tx('Đã mở lại cụm sân', 'Venue reopened'));
    } catch (err: unknown) {
      message.error(getErrorMessage(err, language));
    }
  };

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', paddingBottom: 48 }}>
      <PageHeader
        title={tx('Quản lý cụm sân', 'Manage venues')}
        description={tx(
          'Danh sách các cụm sân thể thao bạn đang làm chủ sở hữu',
          'Sports venues that you own and manage',
        )}
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => navigate('/owner/venues/new', { viewTransition: true })}
          >
            {tx('Thêm cụm sân mới', 'Add new venue')}
          </Button>
        }
      />

      {isError ? (
        <Alert
          type="error"
          showIcon
          title={tx('Không thể tải danh sách cụm sân', 'Could not load venues')}
          description={getErrorMessage(error, language)}
          action={
            <Button size="small" onClick={() => void refetch()}>
              {tx('Thử lại', 'Retry')}
            </Button>
          }
        />
      ) : venues.length === 0 ? (
        <EmptyState
          description={tx(
            'Bạn chưa có cụm sân nào. Đăng ký cụm sân đầu tiên để bắt đầu quản lý sân con, bảng giá và nhận đơn đặt sân.',
            'You have no venues yet. Register your first venue to start managing courts, pricing, and bookings.',
          )}
          action={
            <Button
              type="primary"
              onClick={() => navigate('/owner/venues/new', { viewTransition: true })}
            >
              {tx('Tạo cụm sân ngay', 'Create a venue now')}
            </Button>
          }
        />
      ) : (
        <Row gutter={[20, 20]}>
          {venues.map((venue: VenueDto) => (
            <Col xs={24} md={12} lg={8} key={venue.id}>
              <Card
                hoverable
                cover={
                  <div style={{ height: 180, overflow: 'hidden', background: token.colorFillAlter }}>
                    <Image
                      alt={venue.name}
                      src={venue.imageUrls[0] || VENUE_PLACEHOLDER_IMAGE}
                      fallback={VENUE_PLACEHOLDER_IMAGE}
                      height={180}
                      width="100%"
                      loading="lazy"
                      style={{ objectFit: 'cover' }}
                      preview={false}
                    />
                  </div>
                }
                actions={[
                  <Button
                    key="edit"
                    type="link"
                    icon={<EditOutlined />}
                    onClick={() => navigate(`/owner/venues/${venue.id}`, { viewTransition: true })}
                  >
                    {tx('Quản lý', 'Manage')}
                  </Button>,
                  <Button
                    key="view"
                    type="link"
                    icon={<EyeOutlined />}
                    onClick={() => setPreviewVenueId(venue.id)}
                  >
                    {tx('Xem sân', 'Preview venue')}
                  </Button>,
                  venue.status === 'ACTIVE' ? (
                    <Popconfirm
                      key="hide"
                      title={tx('Xác nhận ẩn cụm sân', 'Confirm hiding venue')}
                      description={tx(
                        'Cụm sân sẽ tạm thời không xuất hiện trên trang tìm kiếm công khai của khách hàng.',
                        'This venue will temporarily not appear in public customer search results.',
                      )}
                      onConfirm={() => handleHideVenue(venue.id)}
                      okText={tx('Ẩn sân', 'Hide venue')}
                      cancelText={tx('Hủy', 'Cancel')}
                      okButtonProps={{ danger: true }}
                    >
                      <Button
                        type="link"
                        danger
                        icon={<StopOutlined />}
                        loading={isHiding && hidingVenueId === venue.id}
                        disabled={isHiding && hidingVenueId !== venue.id}
                      >
                        {tx('Ẩn sân', 'Hide venue')}
                      </Button>
                    </Popconfirm>
                  ) : (
                    <ConfigProvider
                      key="reopen"
                      theme={{
                        token: { colorPrimary: token.colorInfo },
                        components: { Button: { primaryColor: token.colorWhite } },
                      }}
                    >
                      <Button
                        type="primary"
                        onClick={() => handleReopenVenue(venue.id)}
                        loading={isReopening && reopeningVenueId === venue.id}
                        disabled={isReopening && reopeningVenueId !== venue.id}
                      >
                        {tx('Mở lại', 'Reopen')}
                      </Button>
                    </ConfigProvider>
                  ),
                ]}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <Typography.Title level={5} ellipsis={{ rows: 1 }} style={{ marginBottom: 4 }}>
                    {venue.name}
                  </Typography.Title>
                  <StatusDot
                    label={venue.status === 'ACTIVE' ? tx('Đang hoạt động', 'Active') : tx('Tạm ẩn', 'Hidden')}
                    tone={venue.status === 'ACTIVE' ? 'success' : 'muted'}
                  />
                </div>

                <Typography.Paragraph type="secondary" ellipsis={{ rows: 2 }} style={{ fontSize: 13, marginBottom: 8, minHeight: 38 }}>
                  {venue.address}, {venue.district}, {venue.city}
                </Typography.Paragraph>

                <Space style={{ marginTop: 12 }} size="middle" wrap>
                  <Space size={4} style={{ fontSize: 13 }}>
                    <StarOutlined style={{ color: token.colorWarning }} />
                    {venue.reviewCount > 0 ? (
                      <Typography.Text style={{ fontSize: 13 }}>
                        {venue.avgRating.toFixed(1)} ({venue.reviewCount}{' '}
                        {tx('đánh giá', venue.reviewCount === 1 ? 'review' : 'reviews')})
                      </Typography.Text>
                    ) : (
                      <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                        {tx('Chưa có đánh giá', 'No reviews yet')}
                      </Typography.Text>
                    )}
                  </Space>
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    {tx('Hủy trước:', 'Cancel before:')} {venue.cancelBeforeHours}h
                  </Typography.Text>
                </Space>
              </Card>
            </Col>
          ))}
        </Row>
      )}

      <OwnerVenuePreviewModal
        venueId={previewVenueId}
        open={Boolean(previewVenueId)}
        onClose={() => setPreviewVenueId(null)}
      />
    </div>
  );
};

export default OwnerVenuesPage;
