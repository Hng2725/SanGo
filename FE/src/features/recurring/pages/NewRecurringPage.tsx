import { Alert, App, Button, Checkbox, Form, Space, Table, Typography } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  createRecurringSchema,
  addDaysToDateStr,
  dateStrSchema,
  formatMinute,
  recurringPreviewSchema,
  SLOT_MINUTES,
  SPORT_LABELS,
  type CreateRecurringInput,
  type RecurringConflictReason,
  type RecurringHoldDto,
  type RecurringPreviewItemDto,
} from '@sango/shared';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { getErrorCode, getErrorMessage } from '@/common/api/errors';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { useMediaQuery } from '@/common/hooks/useMediaQuery';
import { RHFInput, RHFTextArea } from '@/components/forms/RHFFields';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import { CheckoutPaymentStep } from '@/features/booking';
import styles from '@/features/booking/pages/CheckoutPage.module.css';
import {
  useCreateRecurringMutation,
  useGetRecurringPaymentMutation,
  usePreviewRecurringMutation,
  useReleaseRecurringHoldsMutation,
} from '../api/recurringApi';
import { formatCurrency, formatDate } from '@/common/utils/format';

const conflictLabels: Record<RecurringConflictReason, string> = {
  BOOKED: 'Đã có người đặt hoặc giữ chỗ',
  MAINTENANCE: 'Sân đang bảo trì',
  CLOSED: 'Ngoài giờ mở cửa',
  PAST: 'Đã qua giờ chơi',
};
const contactSchema = createRecurringSchema.pick({ contactPhone: true, note: true });

function countRemainingWeeks(firstDate: string) {
  if (!dateStrSchema.safeParse(firstDate).success) return 0;
  const month = firstDate.slice(0, 7);
  let weeks = 1;
  while (addDaysToDateStr(firstDate, weeks * 7).startsWith(month)) weeks += 1;
  return weeks;
}

export default function NewRecurringPage() {
  const { message } = App.useApp();
  const mobile = useMediaQuery('(max-width: 991px)');
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [review, setReview] = useState<{
    input: CreateRecurringInput;
    payment: RecurringHoldDto;
  }>();
  const [confirmationError, setConfirmationError] = useState<{
    message: string;
    blocked: boolean;
  }>();
  const finalizingRef = useRef(false);
  const requestingRef = useRef(false);
  const mountedRef = useRef(false);
  const activeHolds = useRef<string[] | null>(null);
  const inPaymentRef = useRef(false);
  const [now, setNow] = useState(0);
  const [heldPayment, setHeldPayment] = useState<RecurringHoldDto>();
  const [holdError, setHoldError] = useState<string>();
  const [holding, setHolding] = useState(false);
  const generationRef = useRef(0);
  const holdQueue = useRef<Promise<void>>(Promise.resolve());
  const paymentRequested = params.get('step') === 'payment';
  useDocumentTitle(
    paymentRequested && review ? 'Thanh toán chuyển khoản' : 'Đặt sân theo tháng',
  );
  const form = useForm<z.input<typeof contactSchema>>({
    resolver: zodResolver(contactSchema),
    defaultValues: { contactPhone: '', note: '' },
  });
  const [preview, previewState] = usePreviewRecurringMutation();
  const [getPayment, paymentState] = useGetRecurringPaymentMutation();
  const [releaseHolds, releaseState] = useReleaseRecurringHoldsMutation();
  const [create, createState] = useCreateRecurringMutation();
  const courtId = params.get('courtId');
  const firstDate = params.get('date') ?? '';
  const startMinute = params.get('startMinute');
  const slotCount = params.get('slotCount');
  const selection = useMemo(() => {
    const input = recurringPreviewSchema.safeParse({
      courtId,
      firstDate,
      startMinute: startMinute === null ? undefined : Number(startMinute),
      slotCount: slotCount === null ? undefined : Number(slotCount),
      weeks: countRemainingWeeks(firstDate),
    });
    return input.success ? input.data : undefined;
  }, [courtId, firstDate, startMinute, slotCount]);
  const previewData = previewState.data;
  const available = previewData?.items.filter((item) => item.available) ?? [];
  const [excludedDates, setExcludedDates] = useState<string[]>([]);
  const selected = available.filter((item) => !excludedDates.includes(item.date));
  const selectedTotal = selected.reduce((sum, item) => sum + (item.price ?? 0), 0);
  const selectedKey = selected.map((item) => item.date).join(',');
  const toggleDate = (date: string, checked: boolean) =>
    setExcludedDates((previous) => checked ? previous.filter((value) => value !== date) : [...previous, date]);
  const [scheduleChanged, setScheduleChanged] = useState(false);
  useEffect(() => {
    if (selection) void preview(selection);
  }, [selection, preview]);
  useEffect(() => {
    if (!selection || !previewData || previewState.isLoading || paymentRequested || review) return;
    const generation = ++generationRef.current;
    let cancelled = false;
    const dates = selectedKey ? selectedKey.split(',') : [];
    const timer = window.setTimeout(() => {
      holdQueue.current = holdQueue.current.catch(() => undefined).then(async () => {
        if (cancelled || generation !== generationRef.current) return;
        setHolding(true);
        setHoldError(undefined);
        setHeldPayment(undefined);
        const previous = activeHolds.current;
        activeHolds.current = null;
        try {
          if (previous) await releaseHolds(previous).unwrap();
          if (cancelled || generation !== generationRef.current) return;
          if (!dates.length) return;
          const payment = await getPayment({
            ...selection, skipConflicts: true, expectedDates: dates, expectedTotalPrice: selectedTotal,
          }).unwrap();
          if (cancelled || !mountedRef.current || generation !== generationRef.current) {
            await releaseHolds(payment.holdIds);
            return;
          }
          activeHolds.current = payment.holdIds;
          setNow(Date.now());
          setHeldPayment(payment);
        } catch (error) {
          if (!cancelled && generation === generationRef.current) {
            setHoldError(getErrorMessage(error));
          }
        } finally {
          if (!cancelled && generation === generationRef.current) setHolding(false);
        }
      });
    }, 300);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [selection, previewData, previewState.isLoading, selectedKey, selectedTotal, paymentRequested, review, getPayment, releaseHolds]);
  useEffect(() => {
    if (!heldPayment) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [heldPayment]);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      queueMicrotask(() => {
        if (mountedRef.current || !activeHolds.current || finalizingRef.current) return;
        const ids = activeHolds.current;
        activeHolds.current = null;
        void releaseHolds(ids);
      });
    };
  }, [releaseHolds]);
  useEffect(() => {
    if (!paymentRequested || !review) return;
    inPaymentRef.current = true;
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 1000);
    return () => {
      window.clearInterval(timer);
      inPaymentRef.current = false;
      queueMicrotask(() => {
        if (
          inPaymentRef.current ||
          finalizingRef.current ||
          activeHolds.current !== review.payment.holdIds
        )
          return;
        activeHolds.current = null;
        if (mountedRef.current) setReview((current) => current === review ? undefined : current);
        void releaseHolds(review.payment.holdIds).then(() => {
          if (!mountedRef.current || inPaymentRef.current || activeHolds.current) return;
          setHeldPayment(undefined);
          if (selection) void preview(selection);
        });
      });
    };
  }, [paymentRequested, review, releaseHolds, preview, selection]);
  useEffect(() => {
    if (paymentRequested && !review) {
      const next = new URLSearchParams(params);
      next.delete('step');
      setParams(next, { replace: true });
    }
  }, [paymentRequested, review, params, setParams]);

  const submit = async (input: z.output<typeof contactSchema>) => {
    if (
      !selection ||
      !previewData ||
      !selected.length || !heldPayment || heldPayment.availableDates.join(',') !== selectedKey ||
      previewState.isLoading ||
      releaseState.isLoading ||
      requestingRef.current || holding ||
      activeHolds.current !== heldPayment.holdIds ||
      Date.parse(heldPayment.expiresAt) <= Date.now()
    )
      return;
    requestingRef.current = true;
    setScheduleChanged(false);
    try {
      const schedule = { ...selection, skipConflicts: true };
      const payment = heldPayment;
      setNow(Date.now());
      setReview({ input: { ...schedule, ...input }, payment });
      setConfirmationError(undefined);
      const next = new URLSearchParams(params);
      next.set('step', 'payment');
      setParams(next);
    } catch (error) {
      const code = getErrorCode(error);
      if (code === 'SLOT_ALREADY_BOOKED' || code === 'SLOT_UNAVAILABLE' || code === 'CONFLICT') {
        setScheduleChanged(true);
        void preview(selection);
      }
    } finally {
      requestingRef.current = false;
    }
  };

  const confirmPayment = async () => {
    if (
      !review ||
      activeHolds.current !== review.payment.holdIds ||
      Date.parse(review.payment.expiresAt) <= Date.now() ||
      confirmationError?.blocked ||
      finalizingRef.current
    )
      return;
    finalizingRef.current = true;
    setConfirmationError(undefined);
    try {
      const result = await create({
        ...review.input,
        expectedTotalPrice: review.payment.totalPrice,
        expectedDates: review.payment.availableDates,
        holdIds: review.payment.holdIds,
      }).unwrap();
      activeHolds.current = null;
      void message.success('Đã tạo lịch cố định');
      const [booking] = result.created;
      navigate(
        result.created.length === 1 && booking ? `/me/bookings/${booking.id}` : '/me/recurring',
        { replace: true },
      );
    } catch (error) {
      const code = getErrorCode(error);
      setConfirmationError({
        message: getErrorMessage(error),
        blocked:
          code === 'SLOT_ALREADY_BOOKED' ||
          code === 'SLOT_UNAVAILABLE' ||
          code === 'CONFLICT' ||
          code === 'HOLD_EXPIRED',
      });
    } finally {
      finalizingRef.current = false;
      if (
        (!mountedRef.current || !inPaymentRef.current) &&
        activeHolds.current === review.payment.holdIds
      ) {
        activeHolds.current = null;
        void releaseHolds(review.payment.holdIds);
      }
    }
  };

  if (paymentRequested && review) {
    const { payment } = review;
    const seconds = Math.max(0, Math.ceil((Date.parse(payment.expiresAt) - now) / 1000));
    const expired = seconds === 0;
    const countdown = [Math.floor(seconds / 60), seconds % 60]
      .map((part) => String(part).padStart(2, '0'))
      .join(':');
    return (
      <CheckoutPaymentStep
        venueName={payment.venueName}
        courtName={payment.courtName}
        expiryNotice={
          <Alert
            showIcon
            type={expired ? 'error' : 'warning'}
            title={
              expired
                ? 'Đã hết thời gian giữ chỗ. Quay lại để kiểm tra và giữ lịch mới.'
                : `Thời gian giữ chỗ còn lại: ${countdown}`
            }
          />
        }
        summary={
          <>
            <Typography.Paragraph>
              <strong>{payment.availableDates.length} buổi đặt cố định</strong>
              {' · '}
              {payment.availableDates.map(formatDate).join(', ')}
            </Typography.Paragraph>
            {payment.skippedDates.length > 0 && (
              <Typography.Paragraph type="secondary">
                Bỏ qua các ngày {payment.skippedDates.map(formatDate).join(', ')}.
              </Typography.Paragraph>
            )}
          </>
        }
        sendWithoutTransferLabel="Gửi lịch đặt cố định"
        payment={payment}
        error={confirmationError?.message}
        blocked={Boolean(confirmationError?.blocked)}
        expired={expired}
        loading={createState.isLoading}
        onBack={() => {
          if (!finalizingRef.current) navigate(-1);
        }}
        onConfirm={() => void confirmPayment()}
      />
    );
  }

  const remainingSeconds = heldPayment ? Math.max(0, Math.ceil((Date.parse(heldPayment.expiresAt) - now) / 1000)) : 0;
  const countdown = [Math.floor(remainingSeconds / 60), remainingSeconds % 60].map((part) => String(part).padStart(2, '0')).join(':');
  const availabilityLabel = (item: RecurringPreviewItemDto) =>
    item.available ? (excludedDates.includes(item.date) ? 'Còn trống · Bỏ chọn' : 'Còn trống · Đã chọn') : `Bỏ qua · ${conflictLabels[item.reason ?? 'CLOSED']}`;
  const priceLabel = (price: number | null) => (price === null ? '—' : formatCurrency(price));
  const chooseAgain = previewData?.venueSlug ? `/venues/${previewData.venueSlug}` : '/search';
  return (
    <div className={styles.page}>
      <PageHeader
        title="Đặt sân theo tháng"
        description="Chọn các buổi cùng thứ và giờ trong tháng. Lịch không tự gia hạn."
      />
      {!selection ? (
        <Alert
          type="warning"
          title="Hãy chọn sân và khung giờ trước khi đặt."
          action={<Link to={chooseAgain}>Chọn sân</Link>}
        />
      ) : (
        <div className={styles.sections}>
          <Section
            title="Thông tin sân"
            extra={
              previewData && (
                <span className={styles.sportLabel}>{SPORT_LABELS[previewData.sport]}</span>
              )
            }
          >
            {previewData && (
              <div className={styles.venue}>
                <div className={styles.venueName}>
                  <strong>{previewData.venueName}</strong>
                  <span>Sân con: {previewData.courtName}</span>
                </div>
              </div>
            )}
            <dl className={styles.facts}>
              <div>
                <dt>Tháng đặt sân</dt>
                <dd>{`${firstDate.slice(5, 7)}/${firstDate.slice(0, 4)}`}</dd>
              </div>
              <div>
                <dt>Ngày bắt đầu</dt>
                <dd>{formatDate(firstDate)}</dd>
              </div>
              <div>
                <dt>Khung giờ mỗi tuần</dt>
                <dd>
                  {formatMinute(selection.startMinute)} –{' '}
                  {formatMinute(selection.startMinute + selection.slotCount * SLOT_MINUTES)}
                </dd>
              </div>
              <div>
                <dt>Thời lượng mỗi buổi</dt>
                <dd>{(selection.slotCount * SLOT_MINUTES) / 60} giờ</dd>
              </div>
            </dl>
          </Section>
          <Section title="Lịch và bảng giá">
            {previewState.error ? (
              <Alert
                type="error"
                title={getErrorMessage(previewState.error)}
                action={<Button onClick={() => void preview(selection)}>Thử lại</Button>}
              />
            ) : !previewData || previewState.isLoading ? (
              <Typography.Text role="status">Đang kiểm tra các buổi còn trống…</Typography.Text>
            ) : (
              <>
                {mobile ? (
                  <ul aria-label="Các tuần đặt cố định" className={styles.priceList}>
                    {previewData.items.map((item) => (
                      <li key={item.date}>
                        <div className={styles.priceSlot}>
                          <Typography.Text strong>{formatDate(item.date)}</Typography.Text>
                          <Typography.Text>{availabilityLabel(item)}</Typography.Text>
                          <Checkbox aria-label={`Chọn buổi ${formatDate(item.date)}`} disabled={!item.available} checked={item.available && !excludedDates.includes(item.date)} onChange={(event) => toggleDate(item.date, event.target.checked)} />
                        </div>
                        <span>{priceLabel(item.price)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Table<RecurringPreviewItemDto>
                    rowKey="date"
                    pagination={false}
                    dataSource={previewData.items}
                    className={styles.priceTable}
                    columns={[
                      { title: 'Chọn', render: (_: unknown, item) => <Checkbox aria-label={`Chọn buổi ${formatDate(item.date)}`} disabled={!item.available} checked={item.available && !excludedDates.includes(item.date)} onChange={(event) => toggleDate(item.date, event.target.checked)} /> },
                      {
                        title: 'Ngày chơi',
                        dataIndex: 'date',
                        render: (date: string) => formatDate(date),
                      },
                      {
                        title: 'Trạng thái',
                        render: (_: unknown, item) => availabilityLabel(item),
                      },
                      {
                        title: 'Giá thuê',
                        align: 'right',
                        render: (_: unknown, item) => priceLabel(item.price),
                      },
                    ]}
                  />
                )}
                {!available.length && (
                  <Alert type="warning" title="Khung giờ này không còn buổi trống trong tháng." />
                )}
                <div className={styles.total}>
                  <span>Tổng cộng · {selected.length} buổi</span>
                  <strong>{formatCurrency(selectedTotal)}</strong>
                </div>
              </>
            )}
          </Section>
          <Alert showIcon type={holdError || (heldPayment && !remainingSeconds) ? 'error' : 'warning'}
            title={holding || (selected.length > 0 && (!heldPayment || heldPayment.availableDates.join(',') !== selectedKey)) && !holdError ? 'Đang giữ chỗ…' : holdError ?? (heldPayment ? (remainingSeconds ? `Thời gian giữ chỗ còn lại: ${countdown}` : 'Giữ chỗ đã hết hạn. Vui lòng chọn lại khung giờ.') : 'Chọn ít nhất một buổi để giữ chỗ.')} />
          <Section title="Thông tin liên hệ">
            <Form
              layout="vertical"
              component="form"
              onSubmitCapture={(event) => void form.handleSubmit(submit)(event)}
            >
              <RHFInput
                control={form.control}
                name="contactPhone"
                label="Số điện thoại liên hệ"
                required
              />
              <RHFTextArea control={form.control} name="note" label="Ghi chú" />
              <Space orientation="vertical" style={{ width: '100%' }}>
                {scheduleChanged && (
                  <Alert
                    type="warning"
                    title="Lịch trống hoặc giá đã thay đổi. Vui lòng xem lại trước khi tiếp tục."
                  />
                )}
                {paymentState.error && (
                  <Alert type="error" title={getErrorMessage(paymentState.error)} />
                )}
                <div className={styles.actions}>
                  <Button
                    type="primary"
                    htmlType="submit"
                    loading={paymentState.isLoading}
                    disabled={
                      !selected.length || !heldPayment || heldPayment.availableDates.join(',') !== selectedKey || holding || !remainingSeconds ||
                      previewState.isLoading ||
                      releaseState.isLoading ||
                      Boolean(previewState.error)
                    }
                  >
                    Xác nhận đặt sân
                  </Button>
                  <Link to={chooseAgain} className="ant-btn ant-btn-default">
                    Chọn lại khung
                  </Link>
                </div>
              </Space>
            </Form>
          </Section>
        </div>
      )}
    </div>
  );
}
