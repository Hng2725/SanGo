import React, { useMemo } from 'react';
import {
  Button,
  Card,
  Col,
  Divider,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  theme,
} from 'antd';
import {
  DeleteOutlined,
  PlusOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  formatMinute,
  pricingConfigSchema,
  type PricingConfigInput,
} from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { getDayTypeLabel } from '@/common/i18n/labels';
import { translateValidationMessage } from '@/common/i18n/validation';
import { formatCurrency } from '@/common/utils/format';
import { buildPriceTable } from '../utils/buildPriceTable';
import { applyServerErrors } from '../utils/applyServerErrors';
import styles from './PricingForm.module.css';

export interface PricingFormProps {
  initialValues?: PricingConfigInput;
  onSubmit: (values: PricingConfigInput) => Promise<void>;
  loading?: boolean;
}

export const PricingForm: React.FC<PricingFormProps> = ({
  initialValues = { basePricePerHour: 150_000, rules: [] },
  onSubmit,
  loading = false,
}) => {
  const { token } = theme.useToken();
  const { language, tx } = useLanguage();

  const hourOptions = useMemo(
    () =>
      Array.from({ length: 25 }, (_, i) => ({
        value: i * 60,
        label: i === 24 ? tx('24:00 (Hết ngày)', '24:00 (End of day)') : formatMinute(i * 60),
      })),
    [tx],
  );
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<PricingConfigInput>({
    resolver: zodResolver(pricingConfigSchema),
    defaultValues: initialValues,
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'rules',
  });

  const watchedBase = useWatch({ control, name: 'basePricePerHour' });
  const watchedRules = useWatch({ control, name: 'rules' });

  const priceTable = useMemo(() => {
    return buildPriceTable({
      basePricePerHour: watchedBase || 0,
      rules: watchedRules || [],
    });
  }, [watchedBase, watchedRules]);

  const handleAddGoldenHourPreset = () => {
    append({
      dayType: 'WEEKDAY',
      startMinute: 1020, // 17:00
      endMinute: 1260, // 21:00
      pricePerHour: (watchedBase || 150_000) + 50_000,
      label: tx('Giờ vàng', 'Peak hours'),
    });
  };

  const submit = async (values: PricingConfigInput) => {
    try {
      await onSubmit(values);
    } catch (error: unknown) {
      applyServerErrors(setError, error, language);
    }
  };

  const renderRuleRow = (index: number) => {
    const error = errors.rules?.[index];

    return (
      <Card
        key={fields[index].id}
        size="small"
        style={{
          marginBottom: 12,
          background: token.colorFillAlter,
          border: `1px solid ${token.colorBorderSecondary}`,
        }}
      >
        <Row gutter={[12, 12]} align="top">
          <Col flex="1 1 96px">
            <Form.Item
              label={tx('Bắt đầu', 'Start')}
              validateStatus={error?.startMinute ? 'error' : ''}
              help={translateValidationMessage(error?.startMinute?.message, language)}
              style={{ marginBottom: 0 }}
            >
              <Controller
                control={control}
                name={`rules.${index}.startMinute`}
                render={({ field }) => (
                  <Select
                    {...field}
                    options={hourOptions.slice(0, 24)}
                    style={{ width: '100%' }}
                  />
                )}
              />
            </Form.Item>
          </Col>

          <Col flex="1 1 96px">
            <Form.Item
              label={tx('Kết thúc', 'End')}
              validateStatus={error?.endMinute ? 'error' : ''}
              help={translateValidationMessage(error?.endMinute?.message, language)}
              style={{ marginBottom: 0 }}
            >
              <Controller
                control={control}
                name={`rules.${index}.endMinute`}
                render={({ field }) => (
                  <Select
                    {...field}
                    options={hourOptions.slice(1)}
                    style={{ width: '100%' }}
                  />
                )}
              />
            </Form.Item>
          </Col>

          <Col flex="1 1 96px">
            <Form.Item
              label={tx('Giá / giờ (₫)', 'Price / hour (₫)')}
              validateStatus={error?.pricePerHour ? 'error' : ''}
              help={translateValidationMessage(error?.pricePerHour?.message, language)}
              style={{ marginBottom: 0 }}
            >
              <Controller
                control={control}
                name={`rules.${index}.pricePerHour`}
                render={({ field }) => (
                  <InputNumber
                    {...field}
                    step={10_000}
                    min={10_000}
                    max={10_000_000}
                    formatter={(val) => `${val}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                    parser={(val) => (val ? Number(val.replace(/\./g, '')) : 0)}
                    style={{ width: '100%' }}
                  />
                )}
              />
            </Form.Item>
          </Col>

          <Col flex="1 1 208px">
            <div className={styles.ruleLabelGroup}>
              <Form.Item
                className={styles.ruleLabelField}
                label={
                  <span className={styles.ruleLabelText}>
                    {tx('Tên nhãn (tùy chọn)', 'Label (optional)')}
                  </span>
                }
                validateStatus={error?.label ? 'error' : ''}
                help={translateValidationMessage(error?.label?.message, language)}
                style={{ marginBottom: 0 }}
              >
                <Controller
                  control={control}
                  name={`rules.${index}.label`}
                  render={({ field }) => (
                    <Input
                      {...field}
                      value={field.value ?? ''}
                      placeholder={tx('vd: Giờ vàng', 'e.g. Peak hours')}
                    />
                  )}
                />
              </Form.Item>
              <Button
                type="text"
                danger
                icon={<DeleteOutlined />}
                onClick={() => remove(index)}
                title={tx('Xóa khung giá này', 'Remove this pricing rule')}
                aria-label={tx('Xóa khung giá này', 'Remove this pricing rule')}
              />
            </div>
          </Col>
        </Row>
      </Card>
    );
  };

  return (
    <Form className={styles.form} layout="vertical" component="form" onSubmitCapture={handleSubmit(submit)}>
      <Row gutter={[24, 24]}>
        <Col xs={24} lg={15}>
          <Card title={tx('Cấu hình bảng giá', 'Pricing configuration')} variant="borderless">
            <Form.Item
              label={tx('Giá thuê mặc định / giờ', 'Default hourly rate')}
              validateStatus={errors.basePricePerHour ? 'error' : ''}
              help={translateValidationMessage(errors.basePricePerHour?.message, language)}
              tooltip={tx(
                'Giá áp dụng cho các khung giờ không thuộc quy tắc giá đặc biệt nào',
                'Rate applied to time slots not covered by any special pricing rule',
              )}
              required
            >
              <Controller
                control={control}
                name="basePricePerHour"
                render={({ field }) => (
                  <Space.Compact className={styles.basePrice}>
                    <InputNumber
                      {...field}
                      step={10_000}
                      min={10_000}
                      max={10_000_000}
                      formatter={(val) => `${val}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                      parser={(val) => (val ? Number(val.replace(/\./g, '')) : 0)}
                      style={{ width: '100%' }}
                    />
                    <Button disabled>
                      {tx('₫ / giờ', '₫ / hour')}
                    </Button>
                  </Space.Compact>
                )}
              />
            </Form.Item>

            <Divider />

            {/* Ngày thường */}
            <div style={{ marginBottom: 24 }}>
              <div className={styles.ruleHeader}>
                <Typography.Title level={5} style={{ margin: 0 }}>
                  {tx('Quy tắc Ngày thường (Thứ 2 – Thứ 6)', 'Weekday rules (Mon – Fri)')}
                </Typography.Title>
                <Space wrap className={styles.ruleActions}>
                  <Button
                    size="small"
                    icon={<ThunderboltOutlined />}
                    onClick={handleAddGoldenHourPreset}
                  >
                    {tx('Thêm giờ vàng 17:00–21:00', 'Add peak hours 17:00–21:00')}
                  </Button>
                  <Button
                    size="small"
                    type="dashed"
                    icon={<PlusOutlined />}
                    onClick={() =>
                      append({
                        dayType: 'WEEKDAY',
                        startMinute: 1020,
                        endMinute: 1260,
                        pricePerHour: (watchedBase || 150_000) + 30_000,
                        label: '',
                      })
                    }
                  >
                    {tx('Thêm khung', 'Add rule')}
                  </Button>
                </Space>
              </div>

              {fields
                .map((field, idx) => ({ field, idx }))
                .filter(({ idx }) => watchedRules?.[idx]?.dayType === 'WEEKDAY')
                .map(({ idx }) => renderRuleRow(idx))}

              {fields.filter((_, idx) => watchedRules?.[idx]?.dayType === 'WEEKDAY').length ===
                0 && (
                <Typography.Text type="secondary" style={{ fontStyle: 'italic', display: 'block' }}>
                  {tx(
                    'Chưa có khung giá riêng cho ngày thường (áp dụng giá mặc định cả ngày).',
                    'No special weekday rules yet (default rate applies all day).',
                  )}
                </Typography.Text>
              )}
            </div>

            <Divider />

            {/* Cuối tuần */}
            <div style={{ marginBottom: 24 }}>
              <div className={styles.ruleHeader}>
                <Typography.Title level={5} style={{ margin: 0 }}>
                  {tx('Quy tắc Cuối tuần (Thứ 7 & Chủ nhật)', 'Weekend rules (Sat & Sun)')}
                </Typography.Title>
                <Button
                  size="small"
                  type="dashed"
                  icon={<PlusOutlined />}
                  onClick={() =>
                    append({
                      dayType: 'WEEKEND',
                      startMinute: 480,
                      endMinute: 1320,
                      pricePerHour: (watchedBase || 150_000) + 50_000,
                      label: getDayTypeLabel('WEEKEND', language),
                    })
                  }
                >
                  {tx('Thêm khung cuối tuần', 'Add weekend rule')}
                </Button>
              </div>

              {fields
                .map((field, idx) => ({ field, idx }))
                .filter(({ idx }) => watchedRules?.[idx]?.dayType === 'WEEKEND')
                .map(({ idx }) => renderRuleRow(idx))}

              {fields.filter((_, idx) => watchedRules?.[idx]?.dayType === 'WEEKEND').length ===
                0 && (
                <Typography.Text type="secondary" style={{ fontStyle: 'italic', display: 'block' }}>
                  {tx(
                    'Chưa có khung giá riêng cho cuối tuần (áp dụng giá mặc định cả ngày).',
                    'No special weekend rules yet (default rate applies all day).',
                  )}
                </Typography.Text>
              )}
            </div>

            <Button type="primary" htmlType="submit" loading={loading} style={{ marginTop: 12 }}>
              {tx('Lưu bảng giá', 'Save pricing')}
            </Button>
          </Card>
        </Col>

        {/* Cột xem trước realtime 24h */}
        <Col xs={24} lg={9}>
          <Card
            title={tx('Xem trước bảng giá 24 giờ', '24-hour pricing preview')}
            variant="borderless"
            extra={<Typography.Text type="secondary">{tx('Cập nhật realtime', 'Live preview')}</Typography.Text>}
          >
            <Table
              dataSource={priceTable}
              rowKey="minute"
              size="small"
              pagination={false}
              scroll={{ x: 360, y: 520 }}
              columns={[
                {
                  title: tx('Khung giờ', 'Time slot'),
                  dataIndex: 'minute',
                  width: 90,
                  render: (minute: number) => (
                    <Typography.Text strong style={{ fontSize: 12 }}>
                      {formatMinute(minute)}
                    </Typography.Text>
                  ),
                },
                {
                  title: getDayTypeLabel('WEEKDAY', language),
                  dataIndex: 'weekday',
                  render: (price: number, record) => (
                    <div>
                      <div style={{ fontSize: 13 }}>{formatCurrency(price)}</div>
                      {record.weekdayLabel && (
                        <Tag color="orange" style={{ fontSize: 10, padding: '0 4px', margin: 0 }}>
                          {record.weekdayLabel}
                        </Tag>
                      )}
                    </div>
                  ),
                },
                {
                  title: getDayTypeLabel('WEEKEND', language),
                  dataIndex: 'weekend',
                  render: (price: number, record) => (
                    <div>
                      <div style={{ fontSize: 13 }}>{formatCurrency(price)}</div>
                      {record.weekendLabel && (
                        <Tag color="green" style={{ fontSize: 10, padding: '0 4px', margin: 0 }}>
                          {record.weekendLabel}
                        </Tag>
                      )}
                    </div>
                  ),
                },
              ]}
            />
          </Card>
        </Col>
      </Row>
    </Form>
  );
};

export default PricingForm;
