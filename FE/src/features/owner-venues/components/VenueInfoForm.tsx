import React, { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Button, Card, Col, Dropdown, Form, Image, Input, InputNumber, Row, Select, Space, Typography,
} from 'antd';
import {
  DeleteOutlined, DownOutlined, LinkOutlined, PlusOutlined, UploadOutlined,
} from '@ant-design/icons';
import { Controller, useController, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  createVenueSchema,
  CANCEL_BEFORE_HOURS_STEP,
  MAX_VENUE_IMAGE_BYTES,
  MAX_VENUE_IMAGES,
  venueImageCountSchema,
  VENUE_IMAGE_MIME_TYPES,
  type CreateVenueInput,
} from '@sango/shared';
import type { z } from 'zod';
import { RHFInput, RHFTextArea } from '@/components/forms/RHFFields';
import { IMAGE_ERROR_FALLBACK } from '../constants/venueDisplay';
import { vietnamProvinceOptions } from '../constants/vietnamProvinceOptions';

function normalizeProvinceName(name: string) {
  return name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();
}

export interface VenueInfoFormProps {
  initialValues?: Partial<CreateVenueInput>;
  onSubmit: (values: CreateVenueInput, images: File[]) => Promise<string[] | void>;
  loading?: boolean;
  submitText?: string;
}

export const VenueInfoForm: React.FC<VenueInfoFormProps> = ({
  initialValues = {
    name: '',
    description: '',
    address: '',
    district: '',
    city: '',
    phone: '',
    imageUrls: [],
    cancelBeforeHours: 2,
    latitude: null,
    longitude: null,
  },
  onSubmit,
  loading = false,
  submitText = 'Lưu thông tin',
}) => {
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting, submitCount },
  } = useForm<z.input<typeof createVenueSchema>, unknown, CreateVenueInput>({
    resolver: zodResolver(createVenueSchema),
    defaultValues: {
      name: initialValues.name ?? '',
      description: initialValues.description ?? '',
      address: initialValues.address ?? '',
      district: initialValues.district ?? '',
      city: initialValues.city ?? '',
      phone: initialValues.phone || null,
      imageUrls: initialValues.imageUrls ?? [],
      cancelBeforeHours: initialValues.cancelBeforeHours ?? 2,
      latitude: initialValues.latitude ?? null,
      longitude: initialValues.longitude ?? null,
    },
  });

  const { field: { value: imageUrls = [], onChange: setImageUrls } } =
    useController({ control, name: 'imageUrls' });
  const [selectedFiles, setSelectedFiles] = useState<{ file: File; previewUrl: string }[]>([]);
  const [fileError, setFileError] = useState<string>();
  const fileInput = useRef<HTMLInputElement>(null);
  const selectedFilesRef = useRef(selectedFiles);
  const files = selectedFiles.map((item) => item.file);
  const isSaving = loading || isSubmitting;
  const imageCount = imageUrls.length + selectedFiles.length;
  const canAddImage = imageCount < MAX_VENUE_IMAGES;
  const imageCountValidation = venueImageCountSchema.safeParse(imageCount);
  const countError = submitCount > 0 && !imageCountValidation.success
    ? imageCountValidation.error.issues[0].message
    : undefined;
  const imageError = fileError ?? countError;

  useEffect(() => {
    selectedFilesRef.current = selectedFiles;
  }, [selectedFiles]);

  useEffect(
    () => () => {
      selectedFilesRef.current.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    },
    [],
  );

  const selectFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (!selected.length) return;
    const count = venueImageCountSchema.safeParse(imageCount + selected.length);
    if (!count.success) {
      setFileError(count.error.issues[0].message);
      return;
    }
    if (selected.some((file) => file.size === 0 || file.size > MAX_VENUE_IMAGE_BYTES ||
      (file.type && !VENUE_IMAGE_MIME_TYPES.some((mimeType) => mimeType === file.type)))) {
      setFileError('Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP, tối đa 2 MB mỗi ảnh.');
      return;
    }
    setFileError(undefined);
    const nextEntries = selected.map((file) => ({
      file,
      previewUrl: typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : '',
    }));
    setSelectedFiles([...selectedFiles, ...nextEntries]);
  };

  const saveInfo = async (values: CreateVenueInput) => {
    if (!imageCountValidation.success) return;
    const savedUrls = await onSubmit(values, files);
    if (savedUrls) {
      setImageUrls(savedUrls);
      selectedFiles.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
      setSelectedFiles([]);
      setFileError(undefined);
    }
  };

  return (
    <Form layout="vertical" component="form" onSubmitCapture={handleSubmit(saveInfo)}>
      <Card title="Thông tin cơ bản cụm sân" variant="borderless">
        <Row gutter={[16, 0]}>
          <Col xs={24} md={16}>
            <RHFInput
              control={control}
              name="name"
              label="Tên cụm sân"
              placeholder="Ví dụ: CLB Bóng đá Hoa Lư"
            />
          </Col>
          <Col xs={24} md={8}>
            <Controller
              control={control}
              name="phone"
              render={({ field, fieldState }) => (
                <Form.Item
                  label="Số điện thoại liên hệ"
                  htmlFor="phone"
                  validateStatus={fieldState.error ? 'error' : ''}
                  help={fieldState.error?.message}
                >
                  <Input
                    {...field}
                    id="phone"
                    value={field.value ?? ''}
                    onChange={(event) => field.onChange(event.target.value || null)}
                    size="large"
                    placeholder="0901234567"
                  />
                </Form.Item>
              )}
            />
          </Col>
        </Row>

        <Row gutter={[16, 0]}>
          <Col xs={24} md={12}>
            <RHFInput
              control={control}
              name="address"
              label="Địa chỉ chi tiết"
              placeholder="Số nhà, tên đường, phường..."
            />
          </Col>
          <Col xs={12} md={6}>
            <RHFInput control={control} name="district" label="Quận / Huyện" placeholder="Quận 1" />
          </Col>
          <Col xs={12} md={6}>
            <Controller
              control={control}
              name="city"
              render={({ field, fieldState }) => (
                <Form.Item
                  label="Tỉnh / Thành phố"
                  htmlFor="city"
                  required
                  validateStatus={fieldState.error ? 'error' : undefined}
                  help={fieldState.error?.message}
                >
                  <Select
                    {...field}
                    id="city"
                    value={field.value || undefined}
                    size="large"
                    placeholder="Chọn tỉnh / thành phố"
                    options={vietnamProvinceOptions}
                    popupMatchSelectWidth={false}
                    showSearch={{
                      filterOption: (search, option) =>
                        normalizeProvinceName(option?.label ?? '').includes(
                          normalizeProvinceName(search),
                        ),
                    }}
                  />
                </Form.Item>
              )}
            />
          </Col>
        </Row>

        <RHFTextArea
          control={control}
          name="description"
          label="Mô tả cụm sân"
          placeholder="Giới thiệu về cơ sở vật chất, tiện ích (căn tin, bãi giữ xe, tắm nóng lạnh...)"
        />

        <Form.Item
          label="Chính sách hủy đơn (Số giờ tối thiểu trước giờ chơi)"
          htmlFor="venue-cancel-before"
          tooltip="Đặt hạn hủy miễn phí trước giờ chơi theo bước 30 phút, ví dụ 1,5 hoặc 2,5 giờ."
          validateStatus={errors.cancelBeforeHours ? 'error' : ''}
          help={errors.cancelBeforeHours?.message}
          required
        >
          <Controller
            control={control}
            name="cancelBeforeHours"
            render={({ field }) => (
              <Space.Compact style={{ width: '100%', maxWidth: 200 }}>
                <InputNumber
                  {...field}
                  id="venue-cancel-before"
                  min={0}
                  max={72}
                  step={CANCEL_BEFORE_HOURS_STEP}
                  style={{ width: '100%' }}
                />
                <Button disabled>giờ</Button>
              </Space.Compact>
            )}
          />
        </Form.Item>

        <div style={{ marginTop: 24, marginBottom: 16 }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 12,
            }}
          >
            <Typography.Text strong>
              <Typography.Text type="danger" aria-hidden>*</Typography.Text>
              {' '}Hình ảnh sân
            </Typography.Text>
            <Dropdown
              trigger={['click']}
              placement="bottomRight"
              disabled={!canAddImage || isSaving}
              menu={{
                items: [
                  { key: 'upload', label: 'Tải ảnh lên', icon: <UploadOutlined /> },
                  { key: 'url', label: 'Gắn URL', icon: <LinkOutlined /> },
                ],
                onClick: ({ key }) => {
                  if (key === 'upload') {
                    fileInput.current?.click();
                  } else {
                    setFileError(undefined);
                    setImageUrls([...imageUrls, '']);
                  }
                },
              }}
            >
              <Button
                color="primary"
                variant="outlined"
                icon={<PlusOutlined />}
                htmlType="button"
                aria-haspopup="menu"
                aria-describedby="venue-image-hint"
                disabled={!canAddImage || isSaving}
              >
                Thêm ảnh <DownOutlined aria-hidden />
              </Button>
            </Dropdown>
          </div>

          <input
            ref={fileInput}
            type="file"
            hidden
            style={{ display: 'none' }}
            aria-label="Tải ảnh từ máy"
            accept={VENUE_IMAGE_MIME_TYPES.join(',')}
            multiple
            disabled={!canAddImage || isSaving}
            onChange={selectFiles}
          />
          <Typography.Paragraph
            id="venue-image-hint"
            type={imageError ? 'danger' : 'secondary'}
            role={imageError ? 'alert' : undefined}
          >
            {imageError ?? `Từ 1 đến ${MAX_VENUE_IMAGES} ảnh. JPG, PNG hoặc WebP, tối đa 2 MB mỗi file.`}
          </Typography.Paragraph>

          {selectedFiles.map(({ file, previewUrl }, index) => (
            <Space key={`${file.name}-${index}`} wrap align="center" style={{ display: 'flex', marginBottom: 8 }}>
              {previewUrl && (
                <Image
                  src={previewUrl}
                  alt={`Xem trước ${file.name}`}
                  width={36}
                  height={36}
                  style={{ objectFit: 'cover', borderRadius: 4 }}
                  fallback={IMAGE_ERROR_FALLBACK}
                />
              )}
              <Typography.Text>{file.name}</Typography.Text>
              <Button
                type="text"
                danger
                icon={<DeleteOutlined />}
                aria-label={`Bỏ ảnh ${file.name}`}
                disabled={isSaving}
                onClick={() => {
                  if (previewUrl) URL.revokeObjectURL(previewUrl);
                  setSelectedFiles(selectedFiles.filter((_, i) => i !== index));
                  setFileError(undefined);
                }}
              />
            </Space>
          ))}

          {imageUrls.map((url, idx) => (
            <Row gutter={[12, 12]} key={idx} align="middle" style={{ marginBottom: 8 }}>
              <Col flex="auto">
                <Form.Item
                  style={{ marginBottom: 0 }}
                  help={errors.imageUrls?.[idx]?.message}
                  validateStatus={errors.imageUrls?.[idx] ? 'error' : undefined}
                >
                  <Input
                    aria-label={`URL ảnh ${idx + 1}`}
                    value={url}
                    disabled={isSaving}
                    placeholder="https://example.com/photo.jpg"
                    onChange={(event) => setImageUrls(
                      imageUrls.map((value, i) => i === idx ? event.currentTarget.value : value),
                    )}
                  />
                </Form.Item>
              </Col>
              <Col>
                {url && (
                  <Image
                    src={url}
                    alt={`Ảnh sân ${idx + 1}`}
                    width={36}
                    height={36}
                    style={{ objectFit: 'cover', borderRadius: 4 }}
                    fallback={IMAGE_ERROR_FALLBACK}
                  />
                )}
              </Col>
              <Col>
                <Button
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  aria-label={`Xóa ảnh ${idx + 1}`}
                  disabled={isSaving}
                  onClick={() => {
                    setImageUrls(imageUrls.filter((_, i) => i !== idx));
                    setFileError(undefined);
                  }}
                />
              </Col>
            </Row>
          ))}
        </div>

        <Button type="primary" htmlType="submit" loading={isSaving} style={{ marginTop: 16 }}>
          {submitText}
        </Button>
      </Card>
    </Form>
  );
};

export default VenueInfoForm;
