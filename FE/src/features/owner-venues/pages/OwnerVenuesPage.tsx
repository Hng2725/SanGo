import React from 'react';
import { Link } from 'react-router';
import {
  App,
  Button,
  Card,
  Col,
  ConfigProvider,
  Image,
  Popconfirm,
  Row,
  Space,
  Tag,
  Typography,
  theme,
} from 'antd';
import {
  EditOutlined,
  EyeOutlined,
  PlusOutlined,
  StopOutlined,
} from '@ant-design/icons';
import type { VenueDto } from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { PageHeader } from '@/components/layout/PageHeader';
import { EmptyState } from '@/components/feedback/EmptyState';
import { FullPageSpinner } from '@/components/feedback/FullPageSpinner';
import {
  useHideOwnerVenueMutation,
  useListOwnerVenuesQuery,
  useReopenOwnerVenueMutation,
} from '../api/ownerVenueApi';

export const OwnerVenuesPage: React.FC = () => {
  const { tx } = useLanguage();
  useDocumentTitle(tx('Quản lý cụm sân – SanGo', 'Manage venues – SanGo'));
  const { message } = App.useApp();
  const { token } = theme.useToken();

  const { data: venues = [], isLoading, refetch } = useListOwnerVenuesQuery();
  const [hideVenue, { isLoading: isHiding }] = useHideOwnerVenueMutation();
  const [reopenVenue, { isLoading: isReopening, originalArgs: reopeningVenueId }] =
    useReopenOwnerVenueMutation();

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
      refetch();
    } catch {
      message.error(tx('Không thể ẩn cụm sân', 'Could not hide venue'));
    }
  };

  const handleReopenVenue = async (venueId: string) => {
    try {
      await reopenVenue(venueId).unwrap();
      message.success(tx('Đã mở lại cụm sân', 'Venue reopened'));
    } catch {
      message.error(tx('Không thể mở lại cụm sân', 'Could not reopen venue'));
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
          <Link to="/owner/venues/new">
            <Button type="primary" icon={<PlusOutlined />}>
              {tx('Thêm cụm sân mới', 'Add new venue')}
            </Button>
          </Link>
        }
      />

      {venues.length === 0 ? (
        <EmptyState
          description={tx(
            'Bạn chưa có cụm sân nào. Đăng ký cụm sân đầu tiên để bắt đầu quản lý sân con, bảng giá và nhận đơn đặt sân.',
            'You have no venues yet. Register your first venue to start managing courts, pricing, and bookings.',
          )}
          action={
            <Link to="/owner/venues/new">
              <Button type="primary">{tx('Tạo cụm sân ngay', 'Create a venue now')}</Button>
            </Link>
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
                      src={venue.imageUrls[0] || 'https://placehold.co/800x500?text=SanGo'}
                      height={180}
                      width="100%"
                      style={{ objectFit: 'cover' }}
                      preview={false}
                    />
                  </div>
                }
                actions={[
                  <Link to={`/owner/venues/${venue.id}`} key="edit">
                    <Button type="link" icon={<EditOutlined />}>
                      {tx('Quản lý', 'Manage')}
                    </Button>
                  </Link>,
                  <Link to={`/venues/${venue.slug}`} key="view" target="_blank">
                    <Button type="link" icon={<EyeOutlined />}>
                      {tx('Xem trang', 'View page')}
                    </Button>
                  </Link>,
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
                      <Button type="link" danger icon={<StopOutlined />} loading={isHiding}>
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
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <Typography.Title level={5} ellipsis={{ rows: 1 }} style={{ marginBottom: 4 }}>
                    {venue.name}
                  </Typography.Title>
                  <Tag color={venue.status === 'ACTIVE' ? 'green' : 'default'}>
                    {venue.status === 'ACTIVE' ? tx('Đang hoạt động', 'Active') : tx('Tạm ẩn', 'Hidden')}
                  </Tag>
                </div>

                <Typography.Paragraph type="secondary" ellipsis={{ rows: 2 }} style={{ fontSize: 13, marginBottom: 8, minHeight: 38 }}>
                  {venue.address}, {venue.district}, {venue.city}
                </Typography.Paragraph>

                <Space style={{ marginTop: 12 }} size="middle">
                  <Typography.Text style={{ fontSize: 13 }}>
                    ⭐ {venue.avgRating.toFixed(1)} ({venue.reviewCount}{' '}
                    {tx('đánh giá', venue.reviewCount === 1 ? 'review' : 'reviews')})
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    {tx('Hủy trước:', 'Cancel before:')} {venue.cancelBeforeHours}h
                  </Typography.Text>
                </Space>
              </Card>
            </Col>
          ))}
        </Row>
      )}
    </div>
  );
};

export default OwnerVenuesPage;
