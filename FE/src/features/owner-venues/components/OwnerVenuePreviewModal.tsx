import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Alert,
  Button,
  Divider,
  Image,
  Modal,
  Skeleton,
  Space,
  Tag,
  Typography,
  theme,
} from 'antd';
import {
  ClockCircleOutlined,
  EditOutlined,
  EnvironmentOutlined,
  InfoCircleOutlined,
  PhoneOutlined,
  StarOutlined,
} from '@ant-design/icons';
import { formatMinute, SPORT_LABELS, type OwnerVenueDetailDto } from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
import { formatCurrency } from '@/common/utils/format';
import { StatusDot } from '@/components/feedback/StatusDot';
import { VenueMap } from '@/features/map';
import { useGetOwnerVenueQuery } from '../api/ownerVenueApi';
import {
  VENUE_PLACEHOLDER_IMAGE,
  VN_DAY_NAMES,
  VN_DISPLAY_DAYS,
} from '../constants/venueDisplay';
import styles from './OwnerVenuePreviewModal.module.css';

export interface OwnerVenuePreviewModalProps {
  venueId: string | null;
  open: boolean;
  onClose: () => void;
}

interface VenuePreviewBodyProps {
  venue: OwnerVenueDetailDto;
}

const VenuePreviewBody: React.FC<VenuePreviewBodyProps> = ({ venue }) => {
  const { token } = theme.useToken();
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  const images = venue.imageUrls.length > 0 ? venue.imageUrls : [VENUE_PLACEHOLDER_IMAGE];
  const currentImage = images[activeImageIndex] ?? images[0];
  const allSports = Array.from(new Set(venue.courts.map((court) => court.sport)));

  return (
    <div className={styles.body}>
      <div className={styles.gallery}>
        <div
          className={styles.mainImageWrap}
          style={{
            background: token.colorFillAlter,
            borderRadius: token.borderRadius,
          }}
        >
          <Image.PreviewGroup items={images}>
            <Image
              src={currentImage}
              fallback={VENUE_PLACEHOLDER_IMAGE}
              alt={venue.name}
              width="100%"
              height="100%"
              loading="lazy"
              styles={{
                root: { display: 'block', width: '100%', height: '100%' },
                image: { width: '100%', height: '100%', objectFit: 'cover' },
              }}
            />
          </Image.PreviewGroup>
        </div>

        {images.length > 1 && (
          <div className={styles.thumbnails}>
            {images.map((src, index) => (
              <button
                key={`${src}-${index}`}
                type="button"
                className={styles.thumbnailBtn}
                aria-label={`Xem ảnh ${index + 1}`}
                aria-pressed={index === activeImageIndex}
                onClick={() => setActiveImageIndex(index)}
                style={{
                  borderRadius: token.borderRadiusSM,
                  borderColor: index === activeImageIndex ? token.colorPrimary : 'transparent',
                }}
              >
                <img src={src} alt="" width={64} height={46} loading="lazy" />
              </button>
            ))}
          </div>
        )}
      </div>

      <div>
        <div className={styles.headerRow}>
          <Typography.Title level={4} style={{ margin: 0 }}>
            {venue.name}
          </Typography.Title>
          <StatusDot
            label={venue.status === 'ACTIVE' ? 'Đang hoạt động' : 'Tạm ẩn'}
            tone={venue.status === 'ACTIVE' ? 'success' : 'muted'}
          />
        </div>

        <Space size="middle" wrap style={{ marginTop: 8 }}>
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

          {allSports.length > 0 && (
            <Space size={6} wrap>
              {allSports.map((sport) => (
                <Tag key={sport} color="blue" style={{ margin: 0 }}>
                  {SPORT_LABELS[sport]}
                </Tag>
              ))}
            </Space>
          )}
        </Space>

        {venue.description && (
          <Typography.Paragraph type="secondary" style={{ marginTop: 10, marginBottom: 0 }}>
            {venue.description}
          </Typography.Paragraph>
        )}
      </div>

      <div className={styles.infoGrid}>
        <div className={styles.infoItem}>
          <EnvironmentOutlined style={{ color: token.colorPrimary, marginTop: 3 }} />
          <div>
            <Typography.Text strong style={{ display: 'block' }}>
              Địa chỉ
            </Typography.Text>
            <Typography.Text type="secondary">
              {venue.address}, {venue.district}, {venue.city}
            </Typography.Text>
          </div>
        </div>

        <div className={styles.infoItem}>
          <InfoCircleOutlined style={{ color: token.colorInfo, marginTop: 3 }} />
          <div>
            <Typography.Text strong style={{ display: 'block' }}>
              Chính sách hủy
            </Typography.Text>
            <Typography.Text type="secondary">
              Hủy miễn phí trước giờ chơi {venue.cancelBeforeHours} giờ
            </Typography.Text>
          </div>
        </div>

        {venue.phone && (
          <div className={styles.infoItem}>
            <PhoneOutlined style={{ color: token.colorSuccess, marginTop: 3 }} />
            <div>
              <Typography.Text strong style={{ display: 'block' }}>
                Điện thoại
              </Typography.Text>
              <Typography.Link href={`tel:${venue.phone}`}>{venue.phone}</Typography.Link>
            </div>
          </div>
        )}
      </div>

      <Divider style={{ margin: '4px 0' }} />

      <div>
        <Typography.Title level={5} style={{ marginTop: 0, marginBottom: 10 }}>
          Danh sách sân con ({venue.courts.length})
        </Typography.Title>
        {venue.courts.length === 0 ? (
          <Typography.Text type="secondary">Chưa có sân con nào trong cụm sân này.</Typography.Text>
        ) : (
          <div className={styles.courtList}>
            {venue.courts.map((court) => (
              <div
                key={court.id}
                className={styles.courtRow}
                style={{
                  background: token.colorFillAlter,
                  border: `1px solid ${token.colorBorderSecondary}`,
                  borderRadius: token.borderRadius,
                }}
              >
                <div className={styles.courtMeta}>
                  <Typography.Text strong>{court.name}</Typography.Text>
                  <Tag color="cyan" style={{ margin: 0 }}>
                    {SPORT_LABELS[court.sport]}
                  </Tag>
                  <StatusDot
                    label={court.isActive ? 'Hoạt động' : 'Tạm dừng'}
                    tone={court.isActive ? 'success' : 'muted'}
                  />
                </div>
                <Typography.Text strong style={{ color: token.colorPrimary }}>
                  {formatCurrency(court.basePricePerHour)}/giờ
                </Typography.Text>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <Typography.Title level={5} style={{ marginTop: 0, marginBottom: 10 }}>
          <ClockCircleOutlined style={{ marginRight: 6 }} />
          Giờ mở cửa trong tuần
        </Typography.Title>
        <div className={styles.hoursGrid}>
          {VN_DISPLAY_DAYS.map((dayOfWeek) => {
            const hour = venue.openingHours.find((item) => item.dayOfWeek === dayOfWeek);
            return (
              <div
                key={dayOfWeek}
                className={styles.hourRow}
                style={{
                  background: token.colorFillAlter,
                  border: `1px solid ${token.colorBorderSecondary}`,
                  borderRadius: token.borderRadiusSM,
                }}
              >
                <Typography.Text strong>{VN_DAY_NAMES[dayOfWeek]}</Typography.Text>
                {!hour || hour.isClosed ? (
                  <Tag color="default" style={{ margin: 0 }}>
                    Nghỉ
                  </Tag>
                ) : (
                  <Typography.Text>
                    {formatMinute(hour.openMinute)} – {formatMinute(hour.closeMinute)}
                  </Typography.Text>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <Typography.Title level={5} style={{ marginTop: 0, marginBottom: 10 }}>
          Vị trí bản đồ
        </Typography.Title>
        <VenueMap
          latitude={venue.latitude}
          longitude={venue.longitude}
          name={venue.name}
          address={venue.address}
          height={200}
        />
      </div>
    </div>
  );
};

export const OwnerVenuePreviewModal: React.FC<OwnerVenuePreviewModalProps> = ({
  venueId,
  open,
  onClose,
}) => {
  const navigate = useNavigate();
  const {
    data: venue,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useGetOwnerVenueQuery(venueId ?? '', {
    skip: !open || !venueId,
  });

  const resolvedVenue = venue && venue.id === venueId ? venue : undefined;
  const showLoading = (isLoading || isFetching) && !resolvedVenue;

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={resolvedVenue ? `Chi tiết cụm sân: ${resolvedVenue.name}` : 'Chi tiết cụm sân'}
      width={760}
      destroyOnHidden
      centered
      styles={{ body: { maxHeight: '75vh', overflowY: 'auto', paddingTop: 12 } }}
      footer={[
        <Button key="close" onClick={onClose}>
          Đóng
        </Button>,
        resolvedVenue ? (
          <Button
            key="edit"
            type="primary"
            icon={<EditOutlined />}
            onClick={() => {
              onClose();
              navigate(`/owner/venues/${resolvedVenue.id}`, { viewTransition: true });
            }}
          >
            Chỉnh sửa cụm sân
          </Button>
        ) : null,
      ]}
    >
      {showLoading ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : isError || !resolvedVenue ? (
        <Alert
          type="error"
          showIcon
          title="Không thể tải thông tin cụm sân"
          description={getErrorMessage(error)}
          action={
            <Button size="small" onClick={() => refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : (
        <VenuePreviewBody key={resolvedVenue.id} venue={resolvedVenue} />
      )}
    </Modal>
  );
};

export default OwnerVenuePreviewModal;

