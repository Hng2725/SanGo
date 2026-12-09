import { Alert, App, Button, Checkbox, Form, InputNumber, Space, Table, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  createRecurringSchema,
  formatMinute,
  recurringPreviewSchema,
  type CreateRecurringInput,
  type RecurringConflictReason,
  type RecurringPaymentDto,
  type RecurringPreviewItemDto,
} from '@sango/shared';
import { useForm, useWatch, type Resolver } from 'react-hook-form';
import { z } from 'zod';
import { getErrorCode, getErrorMessage } from '@/common/api/errors';
import { useLanguage, type Language } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { useMediaQuery } from '@/common/hooks/useMediaQuery';
import { RHFInput, RHFTextArea } from '@/components/forms/RHFFields';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import { CheckoutPaymentStep } from '@/features/booking';
import {
  useCreateRecurringMutation,
  useGetRecurringPaymentMutation,
  usePreviewRecurringMutation,
} from '../api/recurringApi';
import { formatCurrency, formatDate } from '@/common/utils/format';

const conflictLabelsVi: Record<RecurringConflictReason, string> = {
  BOOKED: 'Đã có người đặt hoặc giữ chỗ',
  MAINTENANCE: 'Sân đang bảo trì',
  CLOSED: 'Ngoài giờ mở cửa',
  PAST: 'Đã qua giờ chơi',
};

const conflictLabelsEn: Record<RecurringConflictReason, string> = {
  BOOKED: 'Already booked or held',
  MAINTENANCE: 'Court under maintenance',
  CLOSED: 'Outside opening hours',
  PAST: 'Time slot has passed',
};

function getConflictLabel(reason: RecurringConflictReason, language: Language): string {
  return language === 'en' ? conflictLabelsEn[reason] : conflictLabelsVi[reason];
}

export default function NewRecurringPage() {
  const { message } = App.useApp();
  const { language, tx } = useLanguage();
  const mobile = useMediaQuery('(max-width: 991px)');
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [review, setReview] = useState<{ input: CreateRecurringInput; payment: RecurringPaymentDto }>();
  const [confirmationError, setConfirmationError] = useState<{ message: string; blocked: boolean }>();
  const finalizingRef = useRef(false);
  const paymentRequested = params.get('step') === 'payment';
  useDocumentTitle(
    paymentRequested && review
      ? tx('Thanh toán chuyển khoản', 'Bank transfer payment')
      : tx('Đặt cố định hàng tuần', 'Weekly recurring booking'),
  );
  const form = useForm<z.input<typeof createRecurringSchema>>({ resolver: zodResolver(createRecurringSchema) as Resolver<z.input<typeof createRecurringSchema>>, defaultValues: { courtId: params.get('courtId') ?? '', firstDate: params.get('date') ?? '', startMinute: Number(params.get('startMinute') ?? 0), slotCount: Number(params.get('slotCount') ?? 1), weeks: 2, contactPhone: '', note: '', skipConflicts: false } });
  const [preview, previewState] = usePreviewRecurringMutation();
  const [getPayment, paymentState] = useGetRecurringPaymentMutation();
  const [create, createState] = useCreateRecurringMutation();
  const values = useWatch({ control: form.control });
  const { courtId, firstDate, startMinute, slotCount, weeks } = values;
  useEffect(() => {
    const input = recurringPreviewSchema.safeParse({ courtId, firstDate, startMinute, slotCount, weeks });
    if (!input.success) return;
    const timer = window.setTimeout(() => { void preview(input.data); }, 300);
    return () => window.clearTimeout(timer);
  }, [courtId, firstDate, startMinute, slotCount, weeks, preview]);
  useEffect(() => {
    if (paymentRequested && !review) {
      const next = new URLSearchParams(params);
      next.delete('step');
      setParams(next, { replace: true });
    }
  }, [paymentRequested, review, params, setParams]);

  const submit = form.handleSubmit(async (input) => {
    const skipConflicts = input.skipConflicts ?? false;
    try {
      const payment = await getPayment({
        ...recurringPreviewSchema.parse(input),
        skipConflicts,
        contact: { contactPhone: input.contactPhone, note: input.note },
      }).unwrap();
      setReview({ input: { ...input, skipConflicts }, payment });
      setConfirmationError(undefined);
      const next = new URLSearchParams(params);
      next.set('step', 'payment');
      setParams(next);
    } catch {
      // The payment preview error is shown in the form.
    }
  });

  const confirmPayment = async () => {
    if (!review || review.payment.vietQr?.automatic || confirmationError?.blocked || finalizingRef.current) return;
    finalizingRef.current = true;
    setConfirmationError(undefined);
    try {
      await create({
        ...review.input,
        expectedTotalPrice: review.payment.totalPrice,
        expectedDates: review.payment.availableDates,
        paymentCode: review.payment.vietQr?.code,
      }).unwrap();
      void message.success(tx('Đã tạo lịch cố định', 'Recurring booking created'));
      navigate('/me/recurring', { replace: true });
    } catch (error) {
      const code = getErrorCode(error);
      setConfirmationError({
        message: getErrorMessage(error, language),
        blocked:
          code === 'SLOT_ALREADY_BOOKED' || code === 'SLOT_UNAVAILABLE' || code === 'CONFLICT',
      });
    } finally {
      finalizingRef.current = false;
    }
  };

  if (paymentRequested && review) {
    const { payment } = review;
    return (
      <CheckoutPaymentStep
        venueName={payment.venueName}
        courtName={payment.courtName}
        expiryNotice={null}
        summary={
          <>
            <Typography.Paragraph>
              <strong>
                {tx(
                  `${payment.availableDates.length} buổi đặt cố định`,
                  `${payment.availableDates.length} recurring sessions`,
                )}
              </strong>
              {' · '}{payment.availableDates.map(formatDate).join(', ')}
            </Typography.Paragraph>
            {payment.skippedDates.length > 0 && (
              <Typography.Paragraph type="secondary">
                {tx(
                  `Bỏ qua các ngày ${payment.skippedDates.map(formatDate).join(', ')}.`,
                  `Skipped dates: ${payment.skippedDates.map(formatDate).join(', ')}.`,
                )}
              </Typography.Paragraph>
            )}
            <Typography.Paragraph type="secondary">
              {payment.vietQr?.automatic
                ? tx(
                    'SanGo sẽ kiểm tra lại các khung giờ khi xác nhận thanh toán.',
                    'SanGo will re-check availability when payment is confirmed.',
                  )
                : tx(
                    'Các khung giờ sẽ được kiểm tra lại khi bạn gửi lịch đặt.',
                    'Time slots will be re-verified when you submit your recurring booking.',
                  )}
            </Typography.Paragraph>
          </>
        }
        sendWithoutTransferLabel={tx('Gửi lịch đặt cố định', 'Submit recurring booking')}
        payment={payment}
        error={confirmationError?.message}
        blocked={Boolean(confirmationError?.blocked)}
        expired={false}
        loading={createState.isLoading}
        onBack={() => navigate(-1)}
        onConfirm={() => void confirmPayment()}
        onPaid={() => {
          void message.success('Đã thanh toán và gửi lịch cố định');
          navigate('/me/recurring', { replace: true });
        }}
      />
    );
  }

  const selection = recurringPreviewSchema.safeParse({ courtId, firstDate, startMinute, slotCount, weeks });
  const availabilityLabel = (item: RecurringPreviewItemDto) =>
    item.available ? tx('Còn trống', 'Available') : getConflictLabel(item.reason ?? 'CLOSED', language);
  return (
    <div style={{ width: '100%', maxWidth: 720, margin: '0 auto' }}>
      <PageHeader
        title={tx('Đặt cố định hàng tuần', 'Weekly recurring booking')}
        description={tx(
          'Xem trước lịch và giá từng tuần trước khi đặt.',
          'Preview weekly schedule and pricing before booking.',
        )}
      />
      <Section>
        <Form layout="vertical" component="form" onSubmitCapture={submit}>
          {selection.success && (
            <Typography.Paragraph>
              {tx(
                `Giờ đã chọn: ${formatMinute(selection.data.startMinute)} – ${formatMinute(selection.data.startMinute + selection.data.slotCount * 60)} · ${selection.data.slotCount} giờ mỗi tuần`,
                `Selected time: ${formatMinute(selection.data.startMinute)} – ${formatMinute(selection.data.startMinute + selection.data.slotCount * 60)} · ${selection.data.slotCount} ${selection.data.slotCount === 1 ? 'hour' : 'hours'} per week`,
              )}
            </Typography.Paragraph>
          )}
          <RHFInput
            control={form.control}
            name="firstDate"
            label={tx('Ngày bắt đầu (YYYY-MM-DD)', 'Start date (YYYY-MM-DD)')}
          />
          <Space wrap>
            <Form.Item label={tx('Số tuần', 'Number of weeks')}>
              <InputNumber
                aria-label={tx('Số tuần', 'Number of weeks')}
                min={2}
                max={12}
                value={values.weeks}
                onChange={(value) => form.setValue('weeks', value ?? 2)}
              />
            </Form.Item>
            <Form.Item label={tx('Số khung liên tiếp', 'Consecutive slots')}>
              <InputNumber
                aria-label={tx('Số khung liên tiếp', 'Consecutive slots')}
                min={1}
                max={6}
                value={values.slotCount}
                onChange={(value) => form.setValue('slotCount', value ?? 1)}
              />
            </Form.Item>
          </Space>
          <RHFInput
            control={form.control}
            name="contactPhone"
            label={tx('Số điện thoại', 'Phone number')}
            required
          />
          <RHFTextArea control={form.control} name="note" label={tx('Ghi chú', 'Note')} />
          <Form.Item>
            <Checkbox
              checked={values.skipConflicts}
              onChange={(event) => form.setValue('skipConflicts', event.target.checked)}
            >
              {tx('Bỏ qua tuần bị trùng', 'Skip conflicting weeks')}
            </Checkbox>
          </Form.Item>
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            {previewState.error && (
              <Alert type="error" title={getErrorMessage(previewState.error, language)} />
            )}
            {previewState.data && (
              <>
                {mobile ? (
                  <ul
                    aria-label={tx('Các tuần đặt cố định', 'Recurring booking weeks')}
                    style={{ listStyle: 'none', margin: 0, padding: 0 }}
                  >
                    {previewState.data.items.map((item) => (
                      <li key={item.date} style={{ padding: '12px 0', borderBottom: '1px solid var(--sg-line)' }}>
                        <Space orientation="vertical" size={4}>
                          <Typography.Text strong>{formatDate(item.date)}</Typography.Text>
                          <Typography.Text>{availabilityLabel(item)}</Typography.Text>
                          <Typography.Text>{item.price === null ? '—' : formatCurrency(item.price)}</Typography.Text>
                        </Space>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Table<RecurringPreviewItemDto>
                    rowKey="date"
                    pagination={false}
                    dataSource={previewState.data.items}
                    columns={[
                      { title: tx('Ngày', 'Date'), dataIndex: 'date', render: (date: string) => formatDate(date) },
                      { title: tx('Trạng thái', 'Status'), render: (_: unknown, item) => availabilityLabel(item) },
                      { title: tx('Giá', 'Price'), align: 'right', render: (_: unknown, item) => item.price === null ? '—' : formatCurrency(item.price) },
                    ]}
                  />
                )}
                <Typography.Text strong>
                  {tx('Tổng tiền:', 'Total:')} {formatCurrency(previewState.data.totalAvailablePrice)}
                </Typography.Text>
              </>
            )}
            {paymentState.error && (
              <Alert type="error" title={getErrorMessage(paymentState.error, language)} />
            )}
            <Button
              type="primary"
              htmlType="submit"
              block={mobile}
              loading={paymentState.isLoading}
              disabled={createState.isLoading}
            >
              {tx('Đặt cố định', 'Book recurring')}
            </Button>
          </Space>
        </Form>
      </Section>
    </div>
  );
}
