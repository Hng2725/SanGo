import type React from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  Alert,
  Button,
  Card,
  Col,
  Divider,
  Row,
  Space,
  Table,
  Tag,
  Typography,
  theme,
} from 'antd';
import {
  CalendarOutlined,
  CompassOutlined,
  EnvironmentOutlined,
  InfoCircleOutlined,
  PhoneOutlined,
  StarOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { formatMinute, SPORT_LABELS } from '@sango/shared';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { FullPageSpinner } from '@/components/feedback/FullPageSpinner';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorNavigation } from '@/components/layout/ErrorNavigation';
import { VenueMap } from '@/features/map';
import { VN_DAY_NAMES, VN_DISPLAY_DAYS } from '@/features/owner-venues';
import { CourtWeekSchedule } from '@/features/availability/components/CourtWeekSchedule';
import { VenueReviews } from '@/features/reviews';
import { useGetVenueDetailBySlugQuery } from '../api/venueDetailApi';
import { CourtPriceSummary } from '../components/CourtPriceSummary';
import { VenueGallery } from '../components/VenueGallery';

export const VenueDetailPage: React.FC = () => {
  const { token } = theme.useToken();
  const navigate = useNavigate();
  const { slug = '' } = useParams<{ slug: string }>();
  const { data: venue, isLoading, isError } = useGetVenueDetailBySlugQuery(slug);

  useDocumentTitle(venue ? `${venue.name} – Đặt sân` : 'Chi tiết cụm sân – SanGo');

  if (isLoading) {
    return <FullPageSpinner />;
  }

  if (isError || !venue) {
    return (
      <ErrorNavigation>
        <div style={{ maxWidth: 800, margin: '60px auto', padding: '0 16px' }}>
          <EmptyState
            description="Cụm sân này không tồn tại hoặc đã tạm dừng hoạt động."
            action={
              <Button type="primary" onClick={() => navigate('/venues', { viewTransition: true })}>
                Về trang chủ tìm kiếm
              </Button>
            }
          />
        </div>
      </ErrorNavigation>
    );
  }

  const allSports = Array.from(
    new Set(venue.courts.map((c) => c.sport)),
  );

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '24px 16px 64px' }}>
      <Row gutter={[32, 32]}>
        {/* Cột trái: Gallery, Thông tin, Danh sách sân & giá, Lưới lịch, Đánh giá */}
        <Col xs={24} lg={15}>
          <VenueGallery
            key={`${venue.id}-${JSON.stringify(venue.imageUrls)}`}
            venueName={venue.name}
            imageUrls={venue.imageUrls}
          />

          {/* Tiêu đề & Thông tin sân */}
          <div>
            <Typography.Title level={2} style={{ marginBottom: 8 }}>
              {venue.name}
            </Typography.Title>

            <Space size="middle" wrap style={{ marginBottom: 16 }}>
              <Space size={4} style={{ color: token.colorWarning, fontWeight: 600 }}>
                <StarOutlined />
                {venue.reviewCount > 0 ? (
                  <>
                    <span>{venue.avgRating.toFixed(1)}</span>
                    <Typography.Text type="secondary" style={{ fontWeight: 'normal' }}>
                      ({venue.reviewCount} đánh giá)
                    </Typography.Text>
                  </>
                ) : (
                  <Typography.Text type="secondary" style={{ fontWeight: 'normal' }}>
                    Chưa có đánh giá
                  </Typography.Text>
                )}
              </Space>

              <Divider orientation="vertical" />

              <Space size={6}>
                {allSports.map((sport) => (
                  <Tag key={sport} color="blue">
                    {SPORT_LABELS[sport] || sport}
                  </Tag>
                ))}
              </Space>
            </Space>

            {venue.description && (
              <Typography.Paragraph type="secondary" style={{ fontSize: 15, lineHeight: 1.6 }}>
                {venue.description}
              </Typography.Paragraph>
            )}
          </div>

          <Divider />

          <CourtPriceSummary courts={venue.courts} />

          <Divider />

          {/* Khối Lưới lịch & Đặt sân */}
          <div style={{ marginBottom: 36 }}>
            <Typography.Title level={4}>
              <CalendarOutlined style={{ marginRight: 8 }} />
              Lịch trống & Đặt sân
            </Typography.Title>
            <CourtWeekSchedule
              venue={{ id: venue.id, slug: venue.slug, name: venue.name }}
              courts={venue.courts}
            />
          </div>

          {/* Khối Đánh giá */}
          <div>
            <Typography.Title level={4}>
              <StarOutlined style={{ marginRight: 8, color: token.colorWarning }} />
              Đánh giá từ khách hàng ({venue.reviewCount})
            </Typography.Title>
            <VenueReviews venueId={venue.id} />
          </div>
        </Col>

        {/* Cột phải (Sticky trên desktop): Thông tin liên hệ, Chính sách hủy, Giờ mở cửa, Bản đồ */}
        <Col xs={24} lg={9}>
          <div style={{ position: 'sticky', top: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Thông tin liên hệ */}
            <Card title="Thông tin liên hệ & Vị trí" variant="borderless">
              <Space orientation="vertical" size={14} style={{ width: '100%' }}>
                <Space align="start">
                  <EnvironmentOutlined style={{ color: token.colorPrimary, fontSize: 16, marginTop: 4 }} />
                  <div>
                    <Typography.Text strong style={{ display: 'block' }}>
                      Địa chỉ
                    </Typography.Text>
                    <Typography.Text type="secondary">
                      {venue.address}, {venue.district}, {venue.city}
                    </Typography.Text>
                  </div>
                </Space>

                {venue.phone && (
                  <Space align="start">
                    <PhoneOutlined style={{ color: token.colorSuccess, fontSize: 16, marginTop: 4 }} />
                    <div>
                      <Typography.Text strong style={{ display: 'block' }}>
                        Điện thoại liên hệ
                      </Typography.Text>
                      <Typography.Link href={`tel:${venue.phone}`}>
                        {venue.phone}
                      </Typography.Link>
                    </div>
                  </Space>
                )}

                <Space align="start">
                  <UserOutlined style={{ color: token.colorPrimary, fontSize: 16, marginTop: 4 }} />
                  <div>
                    <Typography.Text strong style={{ display: 'block' }}>
                      Chủ sở hữu
                    </Typography.Text>
                    <Typography.Text type="secondary">{venue.owner.fullName}</Typography.Text>
                  </div>
                </Space>
              </Space>

              <Divider style={{ margin: '16px 0' }} />

              {/* Chính sách hủy */}
              <Alert
                title={`Hủy miễn phí trước giờ chơi ${venue.cancelBeforeHours} giờ`}
                type="info"
                showIcon
                icon={<InfoCircleOutlined />}
                style={{ marginBottom: 16 }}
              />

              {/* Bản đồ */}
              <div style={{ marginBottom: 12 }}>
                <VenueMap
                  latitude={venue.latitude}
                  longitude={venue.longitude}
                  name={venue.name}
                  address={venue.address}
                  height={220}
                />
              </div>

              {venue.latitude && venue.longitude && (
                <Button
                  type="default"
                  block
                  icon={<CompassOutlined />}
                  href={`https://www.google.com/maps/dir/?api=1&destination=${venue.latitude},${venue.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Chỉ đường trên Google Maps
                </Button>
              )}
            </Card>

            {/* Giờ mở cửa */}
            <Card title="Giờ mở cửa trong tuần" variant="borderless">
              <Table
                dataSource={VN_DISPLAY_DAYS.map((dayOfWeek) => {
                  const hour = venue.openingHours.find((h) => h.dayOfWeek === dayOfWeek);
                  return {
                    key: dayOfWeek,
                    day: VN_DAY_NAMES[dayOfWeek],
                    hour,
                  };
                })}
                pagination={false}
                size="small"
                showHeader={false}
                columns={[
                  {
                    dataIndex: 'day',
                    render: (text: string) => <Typography.Text strong>{text}</Typography.Text>,
                  },
                  {
                    dataIndex: 'hour',
                    render: (hour?: { isClosed: boolean; openMinute: number; closeMinute: number }) => {
                      if (!hour || hour.isClosed) {
                        return <Tag color="default">Nghỉ</Tag>;
                      }
                      return (
                        <span>
                          {formatMinute(hour.openMinute)} – {formatMinute(hour.closeMinute)}
                        </span>
                      );
                    },
                  },
                ]}
              />
            </Card>
          </div>
        </Col>
      </Row>
    </div>
  );
};

export default VenueDetailPage;
