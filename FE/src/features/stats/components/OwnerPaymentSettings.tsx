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
  onCancel?: () => void;
  onSaved?: () => void;
}

function PaymentSettingsForm({ ownerId, settings, onCancel, onSaved }: PaymentSettingsFormProps) {
  const { message } = App.useApp();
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
      setImageError(PAYMENT_QR_FILE_ERROR);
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
      void message.success('Đã lưu thông tin chuyển khoản');
      onSaved?.();
    } catch (error) {
      setSaveError(getErrorMessage(error));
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
              label="Số tài khoản"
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
              label="Tên ngân hàng"
              htmlFor="owner-bank-name"
              required
              validateStatus={fieldState.error ? 'error' : ''}
              help={fieldState.error?.message}
            >
              <Select
                {...field}
                id="owner-bank-name"
                value={field.value || undefined}
                placeholder="Chọn ngân hàng"
                optionLabelProp="value"
                options={bankOptions}
                showSearch={{
                  filterOption: (search, option) =>
                    option?.searchText.includes(normalizeBankSearch(search)) ?? false,
                }}
                notFoundContent="Không tìm thấy ngân hàng"
              />
            </Form.Item>
          )}
        />
      </div>
      <div className={styles.qrPanel}>
        {qrPreview ? (
          <img className={styles.preview} src={qrPreview} alt="Mã QR chuyển khoản" />
        ) : (
          <div className={styles.placeholder}>Mã QR</div>
        )}
        <div className={styles.qrControls}>
          <strong>Ảnh mã QR chuyển khoản</strong>
          <p>JPG, PNG hoặc WebP, tối đa 1 MB.</p>
          <input
            ref={fileInput}
            className={styles.fileInput}
            type="file"
            accept={PAYMENT_QR_MIME_TYPES.join(',')}
            aria-label="Ảnh mã QR"
            hidden
            disabled={isSubmitting}
            onChange={chooseQr}
          />
          <div className={styles.qrActions}>
            <Button icon={<UploadOutlined />} onClick={() => fileInput.current?.click()}>
              {qrPreview ? 'Đổi ảnh QR' : 'Tải ảnh QR lên'}
            </Button>
            {qrPreview && (
              <Button icon={<DeleteOutlined />} danger type="text" onClick={clearQr}>
                Xóa ảnh QR
              </Button>
            )}
          </div>
          {imageError && <Alert type="error" title={imageError} showIcon />}
        </div>
      </div>
      <div className={styles.footer}>
        {onCancel && <Button onClick={onCancel}>Hủy</Button>}
        <Button type="primary" htmlType="submit" loading={isSubmitting}>
          Lưu thông tin chuyển khoản
        </Button>
        {saveError && <Alert type="error" title={saveError} showIcon />}
      </div>
    </Form>
  );
}

export default function OwnerPaymentSettings({ onCancel, onSaved }: { onCancel?: () => void; onSaved?: () => void }) {
  const ownerId = useAppSelector(selectCurrentUser)?.id;
  const settings = useGetOwnerPaymentSettingsQuery(ownerId ?? skipToken);
  if (!ownerId) return null;

  return (
    <Section title="Thông tin chuyển khoản">
      {settings.isError ? (
        <Alert
          type="error"
          title={getErrorMessage(settings.error)}
          action={<Button onClick={() => void settings.refetch()}>Thử lại</Button>}
          showIcon
        />
      ) : settings.currentData === undefined ? (
        <Skeleton active paragraph={{ rows: 3 }} />
      ) : (
        <PaymentSettingsForm
          key={ownerId}
          ownerId={ownerId}
          settings={settings.currentData}
          onCancel={onCancel}
          onSaved={onSaved}
        />
      )}
    </Section>
  );
}
