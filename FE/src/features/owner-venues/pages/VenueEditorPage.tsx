import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router';
import { App, Button, Card, Tabs } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import type { CreateVenueInput, OpeningHoursInput, UpdateVenueInput } from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { getErrorMessage } from '@/common/api/errors';
import { PageHeader } from '@/components/layout/PageHeader';
import { FullPageSpinner } from '@/components/feedback/FullPageSpinner';
import { ErrorState } from '@/components/feedback/ErrorState';
import { LocationPicker } from '@/features/map';
import {
  useCreateOwnerVenueMutation,
  useGetOwnerVenueQuery,
  useReplaceOpeningHoursMutation,
  useUpdateOwnerVenueMutation,
} from '../api/ownerVenueApi';
import { VenueInfoForm } from '../components/VenueInfoForm';
import { CourtsManager } from '../components/CourtsManager';
import { OpeningHoursForm } from '../components/OpeningHoursForm';
import styles from './VenueEditorPage.module.css';

function venueRequestBody<T extends UpdateVenueInput>(values: T, images: File[]): T | FormData {
  if (!images.length) return values;
  const formData = new FormData();
  formData.append('venue', JSON.stringify(values));
  images.forEach((image) => formData.append('images', image));
  return formData;
}

export const VenueEditorPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { message } = App.useApp();
  const { language, tx } = useLanguage();

  const {
    data: venue,
    isLoading: isVenueLoading,
    isError,
    refetch,
  } = useGetOwnerVenueQuery(id ?? '', { skip: isNew });

  useDocumentTitle(
    isNew
      ? tx('Thêm cụm sân mới – SanGo', 'Add new venue – SanGo')
      : venue
        ? `${venue.name} – ${tx('Quản lý cụm sân', 'Manage venue')}`
        : tx('Quản lý cụm sân – SanGo', 'Manage venues – SanGo'),
  );

  const [createVenue, { isLoading: isCreating }] = useCreateOwnerVenueMutation();
  const [updateVenue, { isLoading: isUpdating }] = useUpdateOwnerVenueMutation();
  const [replaceHours, { isLoading: isReplacingHours }] = useReplaceOpeningHoursMutation();

  const [pickedLocation, setPickedLocation] = useState<{
    venueId: string;
    lat: number;
    lng: number;
  } | null>(null);
  const locationCoords =
    venue && pickedLocation?.venueId === venue.id
      ? { lat: pickedLocation.lat, lng: pickedLocation.lng }
      : null;

  if (!isNew && isVenueLoading) {
    return <FullPageSpinner />;
  }

  if (!isNew && (isError || !venue)) {
    return (
      <ErrorState
        title={tx('Không tìm thấy cụm sân', 'Venue not found')}
        description={tx(
          'Cụm sân này không tồn tại hoặc bạn không có quyền truy cập.',
          'This venue does not exist or you do not have permission to access it.',
        )}
        actions={
          <Button type="primary" onClick={() => refetch()}>
            {tx('Thử lại', 'Try again')}
          </Button>
        }
      />
    );
  }

  const handleInfoSubmit = async (values: CreateVenueInput, images: File[]) => {
    try {
      if (isNew) {
        const created = await createVenue(venueRequestBody(values, images)).unwrap();
        message.success(
          tx(
            'Đã tạo cụm sân thành công! Bạn có thể tiếp tục thêm sân con và chỉnh giờ mở cửa.',
            'Venue created successfully! You can now add courts and configure opening hours.',
          ),
        );
        navigate(`/owner/venues/${created.id}`, { replace: true });
        return created.imageUrls;
      } else {
        if (!venue) return;
        const body: UpdateVenueInput = { ...values };
        // Coordinates are saved independently from the map tab.
        delete body.latitude;
        delete body.longitude;
        const updated = await updateVenue({ id: venue.id, body: venueRequestBody(body, images) }).unwrap();
        message.success(
          tx('Đã lưu thông tin cụm sân thành công', 'Venue information saved successfully'),
        );
        return updated.imageUrls;
      }
    } catch (error: unknown) {
      message.error(getErrorMessage(error, language));
    }
  };

  const handleOpeningHoursSubmit = async (values: OpeningHoursInput) => {
    if (!venue) return;
    try {
      await replaceHours({ venueId: venue.id, body: values }).unwrap();
      message.success(tx('Đã cập nhật giờ mở cửa của cụm sân', 'Opening hours updated'));
    } catch (error: unknown) {
      message.error(getErrorMessage(error, language));
    }
  };

  const handleSaveLocation = async () => {
    if (!venue) return;
    if (!locationCoords) {
      message.warning(
        tx('Vui lòng chọn một điểm trên bản đồ', 'Please select a point on the map'),
      );
      return;
    }
    try {
      await updateVenue({
        id: venue.id,
        body: {
          latitude: locationCoords.lat,
          longitude: locationCoords.lng,
        },
      }).unwrap();
      message.success(
        tx(
          'Đã cập nhật tọa độ vị trí sân thành công',
          'Venue location coordinates updated successfully',
        ),
      );
    } catch (error: unknown) {
      message.error(getErrorMessage(error, language));
    }
  };

  const tabsItems = [
    {
      key: 'info',
      label: tx('Thông tin chung', 'General information'),
      children: (
        <VenueInfoForm
          initialValues={
            venue
              ? {
                  name: venue.name,
                  description: venue.description,
                  address: venue.address,
                  district: venue.district,
                  city: venue.city,
                  phone: venue.phone,
                  cancelBeforeHours: venue.cancelBeforeHours,
                  imageUrls: venue.imageUrls,
                  latitude: venue.latitude,
                  longitude: venue.longitude,
                }
              : undefined
          }
          onSubmit={handleInfoSubmit}
          loading={isCreating || isUpdating}
          submitText={isNew ? tx('Tạo cụm sân', 'Create venue') : tx('Lưu thay đổi', 'Save changes')}
        />
      ),
    },
    {
      key: 'courts',
      label: tx(
        `Sân con (${venue?.courts.length ?? 0})`,
        `Courts (${venue?.courts.length ?? 0})`,
      ),
      disabled: isNew,
      children: venue ? <CourtsManager venueId={venue.id} courts={venue.courts} /> : null,
    },
    {
      key: 'hours',
      label: tx('Giờ mở cửa', 'Opening hours'),
      disabled: isNew,
      children: venue ? (
        <OpeningHoursForm
          initialValues={venue.openingHours}
          onSubmit={handleOpeningHoursSubmit}
          loading={isReplacingHours}
        />
      ) : null,
    },
    {
      key: 'location',
      label: tx('Vị trí bản đồ', 'Map location'),
      disabled: isNew,
      children: (
        <Card title={tx('Định vị cụm sân trên bản đồ', 'Pin venue location on map')} variant="borderless">
          <LocationPicker
            value={
              locationCoords ??
              (venue?.latitude != null && venue?.longitude != null
                ? { lat: venue.latitude, lng: venue.longitude }
                : null)
            }
            onChange={(coords) => {
              if (venue) setPickedLocation({ venueId: venue.id, ...coords });
            }}
            height={420}
          />
          <Button
            type="primary"
            onClick={handleSaveLocation}
            loading={isUpdating}
            style={{ marginTop: 16 }}
            disabled={!locationCoords}
          >
            {tx('Lưu tọa độ vị trí', 'Save location coordinates')}
          </Button>
        </Card>
      ),
    },
  ];

  return (
    <div className={styles.page}>
      <PageHeader
        title={
          isNew
            ? tx('Thêm cụm sân mới', 'Add new venue')
            : (venue?.name ?? tx('Quản lý cụm sân', 'Manage venue'))
        }
        description={
          isNew
            ? tx(
                'Nhập các thông tin cơ bản để khởi tạo cụm sân',
                'Enter basic details to create your venue',
              )
            : `${venue?.address}, ${venue?.district}, ${venue?.city}`
        }
        extra={
          <Button
            icon={<ArrowLeftOutlined />}
            onClick={() => navigate('/owner/venues', { viewTransition: true })}
          >
            {tx('Quay lại danh sách', 'Back to list')}
          </Button>
        }
      />

      <Tabs items={tabsItems} defaultActiveKey="info" type="card" />
    </div>
  );
};

export default VenueEditorPage;
