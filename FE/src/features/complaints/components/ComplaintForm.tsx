import { Alert, App, Button, Form, Input, InputNumber, Select, Space, Upload } from 'antd';
import { UploadOutlined } from '@ant-design/icons';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import {
  COMPLAINT_TYPES,
  COMPLAINT_TYPE_LABELS,
  COMPLAINT_DESIRED_RESOLUTIONS,
  COMPLAINT_DESIRED_RESOLUTION_LABELS,
  MAX_COMPLAINT_ATTACHMENTS,
  MAX_COMPLAINT_IMAGE_BYTES,
  MAX_COMPLAINT_VIDEO_BYTES,
  createComplaintSchema,
  type ComplaintDesiredResolution,
  type ComplaintType,
  type CreateComplaintInput,
  type UploadedComplaintAttachmentDto,
} from '@sango/shared';
import { useAppSelector } from '@/app/hooks';
import { selectCurrentUser } from '@/features/auth/model/authSlice';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { translateValidationMessage } from '@/common/i18n/validation';
import {
  useCreateComplaintMutation,
  useRemoveComplaintAttachmentMutation,
  useUploadComplaintAttachmentMutation,
} from '../api/complaintsApi';
import './ComplaintForm.css';
import { ComplaintAttachment } from './ComplaintAttachment';

const COMPLAINT_TYPE_LABELS_EN: Record<ComplaintType, string> = {
  COURT_QUALITY: 'Court quality',
  SERVICE_ATTITUDE: 'Service attitude',
  WRONG_TIME_OR_COURT: 'Wrong time / court',
  PAYMENT_REFUND: 'Payment & refund',
  OWNER_CANCELLED: 'Cancelled by owner',
  OTHER: 'Other',
};

const COMPLAINT_DESIRED_RESOLUTION_LABELS_EN: Record<ComplaintDesiredResolution, string> = {
  FULL_REFUND: 'Full refund',
  PARTIAL_REFUND: 'Partial refund',
  RESCHEDULE: 'Reschedule',
  NOTE_ONLY: 'Note only',
};

interface ComplaintFormProps {
  venueId: string;
  bookingId: string;
  totalPrice?: number;
  onSuccess?(): void;
}
export function ComplaintForm({ venueId, bookingId, totalPrice, onSuccess }: ComplaintFormProps) {
  const { message } = App.useApp();
  const { language, tx } = useLanguage();
  const phone = useAppSelector(selectCurrentUser)?.phone;
  const [create, state] = useCreateComplaintMutation();
  const [upload, uploadState] = useUploadComplaintAttachmentMutation();
  const [remove, removeState] = useRemoveComplaintAttachmentMutation();
  const form = useForm<z.input<typeof createComplaintSchema>, unknown, CreateComplaintInput>({
    resolver: zodResolver(createComplaintSchema),
    defaultValues: {
      venueId,
      bookingId,
      title: '',
      content: '',
      desiredResolution: 'NOTE_ONLY',
      attachments: [],
      contactPhone: phone || undefined,
    },
  });
  const desired = useWatch({ control: form.control, name: 'desiredResolution' });
  const attachments = useWatch({ control: form.control, name: 'attachments' }) ?? [];
  const submit = form.handleSubmit(async (input) => {
    if (
      input.desiredResolution === 'PARTIAL_REFUND' &&
      totalPrice !== undefined &&
      (input.requestedAmount ?? 0) > totalPrice
    ) {
      form.setError('requestedAmount', {
        message: tx(
          'Số tiền đề nghị hoàn không được vượt quá tổng tiền đơn đặt',
          'Requested refund amount cannot exceed the booking total',
        ),
      });
      return;
    }
    try {
      await create(input).unwrap();
      void message.success(tx('Đã gửi khiếu nại', 'Complaint submitted'));
      onSuccess?.();
    } catch {
      /* Lỗi được hiển thị dưới biểu mẫu. */
    }
  });
  const addFile = async (file: File) => {
    const image = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
    const video = ['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type);
    if (
      (!image && !video) ||
      !file.size ||
      file.size > (image ? MAX_COMPLAINT_IMAGE_BYTES : MAX_COMPLAINT_VIDEO_BYTES)
    ) {
      void message.error(
        tx(
          'Chọn ảnh JPG, PNG, WebP tối đa 5 MB hoặc video MP4, WebM, MOV tối đa 50 MB',
          'Choose a JPG, PNG, or WebP image (max 5 MB) or an MP4, WebM, or MOV video (max 50 MB)',
        ),
      );
      return;
    }
    try {
      const result = await upload(file).unwrap();
      form.setValue('attachments', [...attachments, result], { shouldValidate: true });
    } catch (error) {
      void message.error(getErrorMessage(error, language));
    }
  };
  return (
    <Form className="complaint-form" layout="vertical" component="form" onSubmitCapture={submit}>
      <Controller
        control={form.control}
        name="type"
        render={({ field, fieldState }) => (
          <Form.Item
            label={tx('Loại khiếu nại', 'Complaint type')}
            htmlFor="complaint-type"
            required
            validateStatus={fieldState.error ? 'error' : ''}
            help={translateValidationMessage(fieldState.error?.message, language)}
          >
            <Select
              {...field}
              id="complaint-type"
              placeholder={tx('Chọn loại khiếu nại', 'Select complaint type')}
              options={COMPLAINT_TYPES.map((value) => ({
                value,
                label:
                  language === 'en'
                    ? COMPLAINT_TYPE_LABELS_EN[value]
                    : COMPLAINT_TYPE_LABELS[value],
              }))}
            />
          </Form.Item>
        )}
      />
      <Controller
        control={form.control}
        name="title"
        render={({ field, fieldState }) => (
          <Form.Item
            label={tx('Tiêu đề', 'Title')}
            htmlFor="complaint-title"
            validateStatus={fieldState.error ? 'error' : ''}
            help={translateValidationMessage(fieldState.error?.message, language)}
          >
            <Input {...field} id="complaint-title" maxLength={100} />
          </Form.Item>
        )}
      />
      <Controller
        control={form.control}
        name="content"
        render={({ field, fieldState }) => (
          <Form.Item
            label={tx('Mô tả chi tiết', 'Detailed description')}
            htmlFor="complaint-content"
            required
            validateStatus={fieldState.error ? 'error' : ''}
            help={translateValidationMessage(fieldState.error?.message, language)}
          >
            <Input.TextArea {...field} id="complaint-content" rows={4} maxLength={2000} showCount />
          </Form.Item>
        )}
      />
      <Form.Item
        label={tx('Ảnh / video minh chứng', 'Evidence photos / videos')}
        extra={tx(
          'Tối đa 5 tệp. Ảnh tối đa 5 MB, video tối đa 50 MB.',
          'Up to 5 files. Images max 5 MB, videos max 50 MB.',
        )}
      >
        <Upload
          showUploadList={false}
          accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
          beforeUpload={(file) => {
            void addFile(file);
            return false;
          }}
          disabled={attachments.length >= MAX_COMPLAINT_ATTACHMENTS || uploadState.isLoading || removeState.isLoading}
        >
          <Button icon={<UploadOutlined />} loading={uploadState.isLoading}>
            {tx('Thêm minh chứng', 'Add evidence')}
          </Button>
        </Upload>
        <Space orientation="vertical" style={{ display: 'flex', marginTop: 8 }}>
          {attachments.map((file: UploadedComplaintAttachmentDto) => (
            <div key={file.url}>
              <ComplaintAttachment {...file} /> <span>{file.fileName}</span>{' '}
              <Button
                size="small"
                disabled={removeState.isLoading}
                onClick={() => {
                  void remove(file.url)
                    .unwrap()
                    .then(() =>
                      form.setValue(
                        'attachments',
                        attachments.filter((item) => item.url !== file.url),
                      ),
                    )
                    .catch((error: unknown) => {
                      void message.error(getErrorMessage(error, language));
                    });
                }}
              >
                {tx('Xóa', 'Remove')}
              </Button>
            </div>
          ))}
        </Space>
      </Form.Item>
      <Controller
        control={form.control}
        name="desiredResolution"
        render={({ field }) => (
          <Form.Item
            label={tx('Mong muốn giải quyết', 'Desired resolution')}
            htmlFor="complaint-desired"
          >
            <Select
              {...field}
              id="complaint-desired"
              options={COMPLAINT_DESIRED_RESOLUTIONS.map((value) => ({
                value,
                label:
                  language === 'en'
                    ? COMPLAINT_DESIRED_RESOLUTION_LABELS_EN[value]
                    : COMPLAINT_DESIRED_RESOLUTION_LABELS[value],
              }))}
            />
          </Form.Item>
        )}
      />
      {desired === 'PARTIAL_REFUND' && (
        <Controller
          control={form.control}
          name="requestedAmount"
          render={({ field, fieldState }) => (
            <Form.Item
              label={tx('Số tiền đề nghị hoàn', 'Requested refund amount')}
              htmlFor="complaint-amount"
              required
              validateStatus={fieldState.error ? 'error' : ''}
              help={translateValidationMessage(fieldState.error?.message, language)}
            >
              <InputNumber
                {...field}
                id="complaint-amount"
                min={1}
                max={totalPrice}
                style={{ width: '100%' }}
                addonAfter="₫"
              />
            </Form.Item>
          )}
        />
      )}
      <Controller
        control={form.control}
        name="contactPhone"
        render={({ field, fieldState }) => (
          <Form.Item
            label={tx('Số liên hệ lại', 'Callback phone number')}
            htmlFor="complaint-phone"
            validateStatus={fieldState.error ? 'error' : ''}
            help={translateValidationMessage(fieldState.error?.message, language)}
          >
            <Input
              {...field}
              value={field.value ?? ''}
              onChange={(event) => field.onChange(event.target.value || undefined)}
              id="complaint-phone"
              inputMode="tel"
            />
          </Form.Item>
        )}
      />
      {state.error && <Alert type="error" title={getErrorMessage(state.error, language)} showIcon />}
      <Button
        type="primary"
        htmlType="submit"
        loading={state.isLoading}
        disabled={uploadState.isLoading || removeState.isLoading}
      >
        {tx('Gửi khiếu nại', 'Submit complaint')}
      </Button>
    </Form>
  );
}

