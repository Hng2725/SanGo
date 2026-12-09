import { zodResolver } from '@hookform/resolvers/zod';
import { skipToken } from '@reduxjs/toolkit/query';
import { Alert, App, Button, Form, Input, Select, Skeleton, Typography } from 'antd';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  ownerPaymentSettingsSchema,
  type OwnerPaymentSettingsDto,
  type OwnerPaymentSettingsInput,
} from '@sango/shared';
import { useAppSelector } from '@/app/hooks';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { translateValidationMessage } from '@/common/i18n/validation';
import { Section } from '@/components/layout/Section';
import { selectCurrentUser } from '@/features/auth/model/authSlice';
import {
  useGetOwnerPaymentSettingsQuery,
  useUpdateOwnerPaymentSettingsMutation,
} from '../api/paymentSettingsApi';
import { getVietnameseBankOptions, normalizeBankSearch } from '../constants/vietnameseBankOptions';
import { BankHubSettings } from './BankHubSettings';
import styles from './OwnerPaymentSettings.module.css';

interface PaymentSettingsFormProps {
  ownerId: string;
  settings: OwnerPaymentSettingsDto | null;
  onCancel?: () => void;
  onSaved?: () => void;
}

function PaymentSettingsForm({ ownerId, settings, onCancel, onSaved }: PaymentSettingsFormProps) {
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
  const [saveError, setSaveError] = useState('');
  const bankOptions = getVietnameseBankOptions(settings?.bankName, language);

  const submit = async (values: OwnerPaymentSettingsInput) => {
    setSaveError('');
    try {
      const updated = await saveSettings({
        ownerId,
        input: values,
      }).unwrap();
      reset({ accountNumber: updated.accountNumber, bankName: updated.bankName });
      void message.success(tx('Đã lưu thông tin chuyển khoản', 'Bank transfer details saved'));
      onSaved?.();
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
              help={translateValidationMessage(fieldState.error?.message, language)}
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
              help={translateValidationMessage(fieldState.error?.message, language)}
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
      <Typography.Paragraph type="secondary">
        {tx(
          'SanGo tự tạo mã VietQR theo từng lượt đặt khi ngân hàng được hỗ trợ. Tài khoản nhận tiền cần liên kết SePay để xác nhận tự động.',
          'SanGo generates a VietQR code for each booking when the bank is supported. Link the receiving account with SePay to enable automatic confirmation.',
        )}
      </Typography.Paragraph>
      <div className={styles.footer}>
        {onCancel && <Button onClick={onCancel}>{tx('Hủy', 'Cancel')}</Button>}
        <Button type="primary" htmlType="submit" loading={isSubmitting}>
          {tx('Lưu thông tin chuyển khoản', 'Save bank transfer details')}
        </Button>
        {saveError && <Alert type="error" title={saveError} showIcon />}
      </div>
    </Form>
  );
}

export default function OwnerPaymentSettings({
  onCancel,
  onSaved,
}: {
  onCancel?: () => void;
  onSaved?: () => void;
}) {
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
        <>
          <PaymentSettingsForm
            key={ownerId}
            ownerId={ownerId}
            settings={settings.currentData}
            onCancel={onCancel}
            onSaved={onSaved}
          />
          <BankHubSettings key={`bank-hub-${ownerId}`} ownerId={ownerId} hasPaymentSettings={!!settings.currentData} />
        </>
      )}
    </Section>
  );
}
