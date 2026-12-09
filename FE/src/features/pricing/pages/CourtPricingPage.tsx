import React, { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { App, Button, Space } from 'antd';
import { ArrowLeftOutlined, CopyOutlined } from '@ant-design/icons';
import type { PricingConfigInput } from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { FullPageSpinner } from '@/components/feedback/FullPageSpinner';
import { ErrorState } from '@/components/feedback/ErrorState';
import { PageHeader } from '@/components/layout/PageHeader';
import { getErrorMessage } from '@/common/api/errors';
import {
  useCopyPricingMutation,
  useGetPricingQuery,
  useUpdatePricingMutation,
} from '../api/pricingApi';
import { PricingForm } from '../components/PricingForm';
import { CopyPricingModal } from '../components/CopyPricingModal';
import styles from './CourtPricingPage.module.css';

export const CourtPricingPage: React.FC = () => {
  const navigate = useNavigate();
  const { courtId = '' } = useParams<{ courtId: string }>();
  const [searchParams] = useSearchParams();
  const { message } = App.useApp();
  const { language, tx } = useLanguage();
  const [copyModalOpen, setCopyModalOpen] = useState(false);

  const { data: pricing, isLoading, isError, refetch } = useGetPricingQuery(courtId);
  const [updatePricing, { isLoading: isUpdating }] = useUpdatePricingMutation();
  const [copyPricing, { isLoading: isCopying }] = useCopyPricingMutation();

  useDocumentTitle(tx('Cấu hình bảng giá sân – SanGo', 'Court pricing – SanGo'));

  if (isLoading) {
    return <FullPageSpinner />;
  }

  if (isError || !pricing) {
    return (
      <ErrorState
        title={tx('Không tìm thấy thông tin bảng giá', 'Pricing information not found')}
        description={tx(
          'Không thể tải dữ liệu bảng giá của sân này.',
          'Could not load pricing data for this court.',
        )}
        actions={
          <Button type="primary" onClick={() => refetch()}>
            {tx('Thử lại', 'Try again')}
          </Button>
        }
      />
    );
  }

  const handleSubmit = async (values: PricingConfigInput) => {
    try {
      await updatePricing({ courtId, body: values }).unwrap();
      message.success(tx('Đã cập nhật bảng giá thành công', 'Pricing updated successfully'));
    } catch (error: unknown) {
      message.error(getErrorMessage(error, language));
      throw error;
    }
  };

  const handleCopy = async (targetCourtIds: string[]) => {
    try {
      await copyPricing({ courtId, targetCourtIds }).unwrap();
      message.success(tx('Đã sao chép bảng giá thành công', 'Pricing copied successfully'));
    } catch (error: unknown) {
      message.error(getErrorMessage(error, language));
      throw error;
    }
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title={tx('Cấu hình bảng giá', 'Court pricing')}
        description={tx(
          'Thiết lập giá thuê sân theo giờ cho ngày thường và cuối tuần',
          'Set hourly rental rates for weekdays and weekends',
        )}
        extra={
          <Space wrap className={styles.actions}>
            <Button
              icon={<ArrowLeftOutlined />}
              onClick={() => navigate('/owner/venues', { viewTransition: true })}
            >
              {tx('Quay lại danh sách', 'Back to list')}
            </Button>
            <Button
              icon={<CopyOutlined />}
              onClick={() => setCopyModalOpen(true)}
            >
              {tx('Sao chép sang sân khác', 'Copy to other courts')}
            </Button>
          </Space>
        }
      />

      <PricingForm
        initialValues={{
          basePricePerHour: pricing.basePricePerHour,
          rules: pricing.rules.map((r) => ({
            dayType: r.dayType,
            startMinute: r.startMinute,
            endMinute: r.endMinute,
            pricePerHour: r.pricePerHour,
            label: r.label,
          })),
        }}
        onSubmit={handleSubmit}
        loading={isUpdating}
      />

      <CopyPricingModal
        open={copyModalOpen}
        onClose={() => setCopyModalOpen(false)}
        sourceCourtId={courtId}
        initialVenueId={searchParams.get('venueId') ?? undefined}
        onCopy={handleCopy}
        loading={isCopying}
      />
    </div>
  );
};

export default CourtPricingPage;
