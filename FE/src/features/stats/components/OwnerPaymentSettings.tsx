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
}

function PaymentSettingsForm({ ownerId, settings }: PaymentSettingsFormProps) {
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
  const [saveError, setSaveError] = useState('');
  const bankOptions = getVietnameseBankOptions(settings?.bankName);

  const submit = async (values: OwnerPaymentSettingsInput) => {
    setSaveError('');
    try {
      const updated = await saveSettings({
        ownerId,
        input: values,
      }).unwrap();
      reset({ accountNumber: updated.accountNumber, bankName: updated.bankName });
      void message.success('Đã lưu thông tin chuyển khoản');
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
      <Typography.Paragraph type="secondary">
        SanGo tự tạo mã VietQR theo từng lượt đặt khi ngân hàng được hỗ trợ.
        Tài khoản nhận tiền cần liên kết SePay để xác nhận tự động.
      </Typography.Paragraph>
      <div className={styles.footer}>
        <Button type="primary" htmlType="submit" loading={isSubmitting}>
          Lưu thông tin chuyển khoản
        </Button>
        {saveError && <Alert type="error" title={saveError} showIcon />}
      </div>
    </Form>
  );
}

export default function OwnerPaymentSettings() {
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
        <>
          <PaymentSettingsForm key={ownerId} ownerId={ownerId} settings={settings.currentData} />
          <BankHubSettings key={`bank-hub-${ownerId}`} ownerId={ownerId} hasPaymentSettings={!!settings.currentData} />
        </>
      )}
    </Section>
  );
}
