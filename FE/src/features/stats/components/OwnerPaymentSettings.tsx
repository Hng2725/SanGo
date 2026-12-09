import { DeleteOutlined, UploadOutlined } from '@ant-design/icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { skipToken } from '@reduxjs/toolkit/query';
import { Alert, App, Button, Form, Input, Select, Skeleton } from 'antd';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  MAX_PAYMENT_QR_BYTES,
  ownerPaymentSettingsSchema,
  PAYMENT_QR_FILE_ERROR,
  PAYMENT_QR_MIME_TYPES,
  isOneOf,
  type OwnerPaymentSettingsDto,
  type OwnerPaymentSettingsInput,
} from '@sango/shared';
import { useAppSelector } from '@/app/hooks';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { Section } from '@/components/layout/Section';
import { selectCurrentUser } from '@/features/auth/model/authSlice';
import {
  useGetOwnerPaymentSettingsQuery,
  useUpdateOwnerPaymentSettingsMutation,
} from '../api/paymentSettingsApi';
import { getVietnameseBankOptions, normalizeBankSearch } from '../constants/vietnameseBankOptions';
import styles from './OwnerPaymentSettings.module.css';

interface PaymentSettingsFormProps {
  ownerId: string;
  settings: OwnerPaymentSettingsDto | null;
}

function PaymentSettingsForm({ ownerId, settings }: PaymentSettingsFormProps) {
  const { message } = App.useApp();
  const { language, tx } = useLanguage();
  const {
    control,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm<OwnerPaymentSettingsInput>({
    resolver: zodResolver(ownerPaymentSettingsSchema),
    defaultValues: {
      accountNumber: settings?.accountNumber ?? '',
      bankName: settings?.bankName ?? '',
    },
  });
  const [saveSettings] = useUpdateOwnerPaymentSettingsMutation();
  const [selectedImage, setSelectedImage] = useState<{ file: File; url: string }>();
  const [removeImage, setRemoveImage] = useState(false);
  const [imageError, setImageError] = useState('');
  const [saveError, setSaveError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const bankOptions = getVietnameseBankOptions(settings?.bankName);
  const qrPreview = selectedImage?.url ?? (!removeImage ? settings?.qrImageDataUrl : null);

  useEffect(
    () => () => {
      if (selectedImage) URL.revokeObjectURL(selectedImage.url);
    },
    [selectedImage],
  );

  const chooseQr = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (
      file.size === 0 ||
      file.size > MAX_PAYMENT_QR_BYTES ||
      (file.type && !isOneOf(PAYMENT_QR_MIME_TYPES, file.type))
    ) {
      setImageError(tx(PAYMENT_QR_FILE_ERROR, 'Choose a JPG, PNG, or WebP image up to 1 MB.'));
      return;
    }
    setImageError('');
    setRemoveImage(false);
    setSelectedImage({ file, url: URL.createObjectURL(file) });
  };

  const clearQr = () => {
    setImageError('');
    setSelectedImage(undefined);
    setRemoveImage(Boolean(settings?.qrImageDataUrl));
  };

  const submit = async (values: OwnerPaymentSettingsInput) => {
    setSaveError('');
    try {
      const updated = await saveSettings({
        ownerId,
        input: removeImage ? { ...values, qrAction: 'remove' } : values,
        qrImage: selectedImage?.file,
      }).unwrap();
      reset({ accountNumber: updated.accountNumber, bankName: updated.bankName });
      setSelectedImage(undefined);
      setRemoveImage(false);
      setImageError('');
      void message.success(tx('Đã lưu thông tin chuyển khoản', 'Bank transfer details saved'));
    } catch (error) {
      setSaveError(getErrorMessage(error, language));
    }
  };

  return (
    <Form
      layout="vertical"
      component="form"
      disabled={isSubmitting}
      onFinish={handleSubmit(submit)}
    >
      <div className={styles.bankFields}>
        <Controller
          control={control}
          name="accountNumber"
          render={({ field, fieldState }) => (
            <Form.Item
              label={tx('Số tài khoản', 'Account number')}
              htmlFor="owner-account-number"
              required
              validateStatus={fieldState.error ? 'error' : ''}
              help={fieldState.error?.message}
            >
              <Input {...field} id="owner-account-number" inputMode="numeric" maxLength={34} />
            </Form.Item>
          )}
        />
        <Controller
          control={control}
          name="bankName"
          render={({ field, fieldState }) => (
            <Form.Item
              label={tx('Tên ngân hàng', 'Bank name')}
              htmlFor="owner-bank-name"
              required
              validateStatus={fieldState.error ? 'error' : ''}
              help={fieldState.error?.message}
            >
              <Select
                {...field}
                id="owner-bank-name"
                value={field.value || undefined}
                placeholder={tx('Chọn ngân hàng', 'Select a bank')}
                optionLabelProp="value"
                options={bankOptions}
                showSearch={{
                  filterOption: (search, option) =>
                    option?.searchText.includes(normalizeBankSearch(search)) ?? false,
                }}
                notFoundContent={tx('Không tìm thấy ngân hàng', 'No bank found')}
              />
            </Form.Item>
          )}
        />
      </div>
      <div className={styles.qrPanel}>
        {qrPreview && (
          <img
            className={styles.preview}
            src={qrPreview}
            alt={tx('Mã QR chuyển khoản', 'Bank transfer QR code')}
          />
        )}
        <div className={styles.qrControls}>
          <strong>{tx('Ảnh mã QR chuyển khoản', 'Bank transfer QR image')}</strong>
          <p>{tx('JPG, PNG hoặc WebP, tối đa 1 MB.', 'JPG, PNG, or WebP, up to 1 MB.')}</p>
          <input
            ref={fileInput}
            className={styles.fileInput}
            type="file"
            accept={PAYMENT_QR_MIME_TYPES.join(',')}
            aria-label={tx('Ảnh mã QR', 'QR image')}
            hidden
            disabled={isSubmitting}
            onChange={chooseQr}
          />
          <div className={styles.qrActions}>
            <Button icon={<UploadOutlined />} onClick={() => fileInput.current?.click()}>
              {qrPreview ? tx('Đổi ảnh QR', 'Change QR image') : tx('Tải ảnh QR lên', 'Upload QR image')}
            </Button>
            {qrPreview && (
              <Button icon={<DeleteOutlined />} danger type="text" onClick={clearQr}>
                {tx('Xóa ảnh QR', 'Remove QR image')}
              </Button>
            )}
          </div>
          {imageError && <Alert type="error" title={imageError} showIcon />}
        </div>
      </div>
      <div className={styles.footer}>
        <Button type="primary" htmlType="submit" loading={isSubmitting}>
          {tx('Lưu thông tin chuyển khoản', 'Save bank transfer details')}
        </Button>
        {saveError && <Alert type="error" title={saveError} showIcon />}
      </div>
    </Form>
  );
}

export default function OwnerPaymentSettings() {
  const { language, tx } = useLanguage();
  const ownerId = useAppSelector(selectCurrentUser)?.id;
  const settings = useGetOwnerPaymentSettingsQuery(ownerId ?? skipToken);
  if (!ownerId) return null;

  return (
    <Section title={tx('Thông tin chuyển khoản', 'Bank transfer details')}>
      {settings.isError ? (
        <Alert
          type="error"
          title={getErrorMessage(settings.error, language)}
          action={<Button onClick={() => void settings.refetch()}>{tx('Thử lại', 'Retry')}</Button>}
          showIcon
        />
      ) : settings.currentData === undefined ? (
        <Skeleton active paragraph={{ rows: 3 }} />
      ) : (
        <PaymentSettingsForm key={ownerId} ownerId={ownerId} settings={settings.currentData} />
      )}
    </Section>
  );
}
