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
  type CreateComplaintInput,
  type UploadedComplaintAttachmentDto,
} from '@sango/shared';
import { useAppSelector } from '@/app/hooks';
import { selectCurrentUser } from '@/features/auth/model/authSlice';
import { getErrorMessage } from '@/common/api/errors';
<<<<<<< HEAD
import {
  useCreateComplaintMutation,
  useRemoveComplaintAttachmentMutation,
  useUploadComplaintAttachmentMutation,
} from '../api/complaintsApi';
import './ComplaintForm.css';
import { ComplaintAttachment } from './ComplaintAttachment';

interface ComplaintFormProps {
  venueId: string;
  bookingId: string;
  totalPrice?: number;
  onSuccess?(): void;
}
export function ComplaintForm({ venueId, bookingId, totalPrice, onSuccess }: ComplaintFormProps) {
  const { message } = App.useApp();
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
        message: 'Số tiền đề nghị hoàn không được vượt quá tổng tiền đơn đặt',
      });
      return;
    }
    try {
      await create(input).unwrap();
      void message.success('Đã gửi khiếu nại');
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
        'Chọn ảnh JPG, PNG, WebP tối đa 5 MB hoặc video MP4, WebM, MOV tối đa 50 MB',
      );
      return;
    }
    try {
      const result = await upload(file).unwrap();
      form.setValue('attachments', [...attachments, result], { shouldValidate: true });
    } catch (error) {
      void message.error(getErrorMessage(error));
    }
  };
  return (
    <Form className="complaint-form" layout="vertical" component="form" onSubmitCapture={submit}>
      <Controller
        control={form.control}
        name="type"
        render={({ field, fieldState }) => (
          <Form.Item
            label="Loại khiếu nại"
            htmlFor="complaint-type"
            required
            validateStatus={fieldState.error ? 'error' : ''}
            help={fieldState.error?.message}
          >
            <Select
              {...field}
              id="complaint-type"
              placeholder="Chọn loại khiếu nại"
              options={COMPLAINT_TYPES.map((value) => ({
                value,
                label: COMPLAINT_TYPE_LABELS[value],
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
            label="Tiêu đề"
            htmlFor="complaint-title"
            validateStatus={fieldState.error ? 'error' : ''}
            help={fieldState.error?.message}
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
            label="Mô tả chi tiết"
            htmlFor="complaint-content"
            required
            validateStatus={fieldState.error ? 'error' : ''}
            help={fieldState.error?.message}
          >
            <Input.TextArea {...field} id="complaint-content" rows={4} maxLength={2000} showCount />
          </Form.Item>
        )}
      />
      <Form.Item
        label="Ảnh / video minh chứng"
        extra="Tối đa 5 tệp. Ảnh tối đa 5 MB, video tối đa 50 MB."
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
            Thêm minh chứng
          </Button>
        </Upload>
        <Space direction="vertical" style={{ display: 'flex', marginTop: 8 }}>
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
                      void message.error(getErrorMessage(error));
                    });
                }}
              >
                Xóa
              </Button>
            </div>
          ))}
        </Space>
      </Form.Item>
      <Controller
        control={form.control}
        name="desiredResolution"
        render={({ field }) => (
          <Form.Item label="Mong muốn giải quyết" htmlFor="complaint-desired">
            <Select
              {...field}
              id="complaint-desired"
              options={COMPLAINT_DESIRED_RESOLUTIONS.map((value) => ({
                value,
                label: COMPLAINT_DESIRED_RESOLUTION_LABELS[value],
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
              label="Số tiền đề nghị hoàn"
              htmlFor="complaint-amount"
              required
              validateStatus={fieldState.error ? 'error' : ''}
              help={fieldState.error?.message}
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
            label="Số liên hệ lại"
            htmlFor="complaint-phone"
            validateStatus={fieldState.error ? 'error' : ''}
            help={fieldState.error?.message}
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
      {state.error && <Alert type="error" title={getErrorMessage(state.error)} showIcon />}
      <Button
        type="primary"
        htmlType="submit"
        loading={state.isLoading}
        disabled={uploadState.isLoading || removeState.isLoading}
      >
        Gửi khiếu nại
=======
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useCreateComplaintMutation } from '../api/complaintsApi';

interface ComplaintFormProps { venueId: string; bookingId?: string; onSuccess?(): void }

export function ComplaintForm({ venueId, bookingId, onSuccess }: ComplaintFormProps) {
  const { message } = App.useApp();
  const { language, tx } = useLanguage();
  const [create, state] = useCreateComplaintMutation();
  const form = useForm<CreateComplaintInput>({ resolver: zodResolver(createComplaintSchema), defaultValues: { venueId, bookingId, title: '', content: '' } });
  const submit = form.handleSubmit(async (input) => {
    try {
      await create(input).unwrap();
      message.success(tx('Đã gửi khiếu nại', 'Complaint submitted'));
      form.reset({ venueId, bookingId, title: '', content: '' });
      onSuccess?.();
    } catch { /* Rendered below. */ }
  });
  return (
    <Form layout="vertical" component="form" onSubmitCapture={submit}>
      <RHFInput control={form.control} name="title" label={tx('Tiêu đề', 'Subject')} />
      <RHFTextArea control={form.control} name="content" label={tx('Nội dung', 'Details')} />
      {state.error && <Alert type="error" message={getErrorMessage(state.error, language)} />}
      <Button type="primary" htmlType="submit" loading={state.isLoading}>
        {tx('Gửi khiếu nại', 'Submit complaint')}
>>>>>>> 9d483ef19aa226f8e875dde1982f5465532f549e
      </Button>
    </Form>
  );
}
