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
  type RecurringPaymentDto,
  type RecurringPreviewItemDto,
} from '@sango/shared';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { getErrorCode, getErrorMessage } from '@/common/api/errors';
import { useLanguage, type Language } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { useMediaQuery } from '@/common/hooks/useMediaQuery';
import { RHFInput, RHFTextArea } from '@/components/forms/RHFFields';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import { CheckoutPaymentStep } from '@/features/booking';
import styles from '@/features/booking/pages/CheckoutPage.module.css';
import {
  useCreateRecurringMutation,
  useGetRecurringCheckoutMutation,
  useGetRecurringPaymentMutation,
  usePreviewRecurringMutation,
  useReleaseRecurringHoldsMutation,
} from '../api/recurringApi';
import { formatCurrency, formatDate } from '@/common/utils/format';

const conflictLabelsVi: Record<RecurringConflictReason, string> = {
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
  const [review, setReview] = useState<{
    input: CreateRecurringInput;
    payment: RecurringPaymentDto;
    holds?: RecurringHoldDto;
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
    paymentRequested && review
      ? tx('Thanh toán chuyển khoản', 'Bank transfer payment')
      : tx('Đặt sân theo tháng', 'Monthly recurring booking'),
  );
  const form = useForm<z.input<typeof contactSchema>>({
    resolver: zodResolver(contactSchema),
    defaultValues: { contactPhone: '', note: '' },
  });
  const [preview, previewState] = usePreviewRecurringMutation();
  const [getPayment, paymentState] = useGetRecurringPaymentMutation();
  const [getCheckout, checkoutState] = useGetRecurringCheckoutMutation();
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
    if (!paymentRequested || !review?.holds) return;
    const holds = review.holds;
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
          activeHolds.current !== holds.holdIds
        )
          return;
        activeHolds.current = null;
        if (mountedRef.current) setReview((current) => current === review ? undefined : current);
        void releaseHolds(holds.holdIds).then(() => {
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
      !selected.length ||
      !heldPayment ||
      heldPayment.availableDates.join(',') !== selectedKey ||
      previewState.isLoading ||
      releaseState.isLoading ||
      requestingRef.current ||
      holding ||
      activeHolds.current !== heldPayment.holdIds ||
      Date.parse(heldPayment.expiresAt) <= Date.now()
    )
      return;
    requestingRef.current = true;
    setScheduleChanged(false);
    try {
      const schedule = { ...selection, skipConflicts: true };
      const expectedDates = selected.map((item) => item.date);
      await releaseHolds(heldPayment.holdIds).unwrap();
      activeHolds.current = null;
      setHeldPayment(undefined);
      const checkout = await getCheckout({
        ...schedule,
        expectedDates,
        expectedTotalPrice: selectedTotal,
        contact: { contactPhone: input.contactPhone, note: input.note },
      }).unwrap();
      const details: CreateRecurringInput = {
        ...schedule,
        ...input,
        expectedDates,
        expectedTotalPrice: selectedTotal,
      };
      if (checkout.vietQr?.automatic) {
        setReview({ input: details, payment: checkout });
      } else {
        const holds = await getPayment({
          ...schedule,
          expectedDates,
          expectedTotalPrice: selectedTotal,
        }).unwrap();
        activeHolds.current = holds.holdIds;
        setHeldPayment(holds);
        setReview({
          input: details,
          payment: checkout,
          holds,
        });
      }
      setNow(Date.now());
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
      review.payment.vietQr?.automatic ||
      (review.holds &&
        (activeHolds.current !== review.holds.holdIds ||
          Date.parse(review.holds.expiresAt) <= Date.now())) ||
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
        ...(review.holds ? { holdIds: review.holds.holdIds } : {}),
      }).unwrap();
      activeHolds.current = null;
      void message.success(tx('Đã tạo lịch cố định', 'Recurring booking created'));
      const [booking] = result.created;
      navigate(
        result.created.length === 1 && booking ? `/me/bookings/${booking.id}` : '/me/recurring',
        { replace: true },
      );
    } catch (error) {
      const code = getErrorCode(error);
      setConfirmationError({
        message: getErrorMessage(error, language),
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
        review.holds &&
        activeHolds.current === review.holds.holdIds
      ) {
        activeHolds.current = null;
        void releaseHolds(review.holds.holdIds);
      }
    }
  };

  if (paymentRequested && review) {
    const { payment } = review;
    const holds = review.holds;
    const seconds = holds ? Math.max(0, Math.ceil((Date.parse(holds.expiresAt) - now) / 1000)) : 0;
    const expired = Boolean(holds && seconds === 0);
    const countdown = [Math.floor(seconds / 60), seconds % 60]
      .map((part) => String(part).padStart(2, '0'))
      .join(':');
    return (
      <CheckoutPaymentStep
        venueName={payment.venueName}
        courtName={payment.courtName}
        expiryNotice={holds ? (
          <Alert
            showIcon
            type={expired ? 'error' : 'warning'}
            title={
              expired
                ? tx(
                    'Đã hết thời gian giữ chỗ. Quay lại để kiểm tra và giữ lịch mới.',
                    'The hold expired. Go back to check availability and hold the schedule again.',
                  )
                : tx(
                    `Thời gian giữ chỗ còn lại: ${countdown}`,
                    `Time remaining on hold: ${countdown}`,
                  )
            }
          />
        ) : null}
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
        expired={expired}
        loading={createState.isLoading}
        onBack={() => {
          if (!finalizingRef.current) navigate(-1);
        }}
        onConfirm={() => void confirmPayment()}
        onPaid={() => {
          void message.success('Đã thanh toán và gửi lịch cố định');
          navigate('/me/recurring', { replace: true });
        }}
      />
    );
  }

  const remainingSeconds = heldPayment ? Math.max(0, Math.ceil((Date.parse(heldPayment.expiresAt) - now) / 1000)) : 0;
  const countdown = [Math.floor(remainingSeconds / 60), remainingSeconds % 60].map((part) => String(part).padStart(2, '0')).join(':');
  const availabilityLabel = (item: RecurringPreviewItemDto) =>
    item.available
      ? excludedDates.includes(item.date)
        ? tx('Còn trống · Bỏ chọn', 'Available · Unselected')
        : tx('Còn trống · Đã chọn', 'Available · Selected')
      : tx(
          `Bỏ qua · ${getConflictLabel(item.reason ?? 'CLOSED', language)}`,
          `Skipped · ${getConflictLabel(item.reason ?? 'CLOSED', language)}`,
        );
  const priceLabel = (price: number | null) => (price === null ? '—' : formatCurrency(price));
  const chooseAgain = previewData?.venueSlug ? `/venues/${previewData.venueSlug}` : '/search';
  return (
    <div className={styles.page}>
      <PageHeader
        title={tx('Đặt sân theo tháng', 'Monthly recurring booking')}
        description={tx(
          'Chọn các buổi cùng thứ và giờ trong tháng. Lịch không tự gia hạn.',
          'Choose sessions on the same weekday and time this month. The schedule does not renew automatically.',
        )}
      />
      {!selection ? (
        <Alert
          type="warning"
          title={tx('Hãy chọn sân và khung giờ trước khi đặt.', 'Choose a court and time slot before booking.')}
          action={<Link to={chooseAgain}>{tx('Chọn sân', 'Choose a court')}</Link>}
        />
      ) : (
        <div className={styles.sections}>
          <Section
            title={tx('Thông tin sân', 'Court details')}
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
                  <span>{tx(`Sân con: ${previewData.courtName}`, `Court: ${previewData.courtName}`)}</span>
                </div>
              </div>
            )}
            <dl className={styles.facts}>
              <div>
                <dt>{tx('Tháng đặt sân', 'Booking month')}</dt>
                <dd>{`${firstDate.slice(5, 7)}/${firstDate.slice(0, 4)}`}</dd>
              </div>
              <div>
                <dt>{tx('Ngày bắt đầu', 'Start date')}</dt>
                <dd>{formatDate(firstDate)}</dd>
              </div>
              <div>
                <dt>{tx('Khung giờ mỗi tuần', 'Weekly time slot')}</dt>
                <dd>
                  {formatMinute(selection.startMinute)} –{' '}
                  {formatMinute(selection.startMinute + selection.slotCount * SLOT_MINUTES)}
                </dd>
              </div>
              <div>
                <dt>{tx('Thời lượng mỗi buổi', 'Session duration')}</dt>
                <dd>{tx(`${(selection.slotCount * SLOT_MINUTES) / 60} giờ`, `${(selection.slotCount * SLOT_MINUTES) / 60} hours`)}</dd>
              </div>
            </dl>
          </Section>
          <Section title={tx('Lịch và bảng giá', 'Schedule and pricing')}>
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
                  <ul aria-label={tx('Các tuần đặt cố định', 'Recurring booking weeks')} className={styles.priceList}>
                    {previewData.items.map((item) => (
                      <li key={item.date}>
                        <div className={styles.priceSlot}>
                          <Typography.Text strong>{formatDate(item.date)}</Typography.Text>
                          <Typography.Text>{availabilityLabel(item)}</Typography.Text>
                          <Checkbox aria-label={tx(`Chọn buổi ${formatDate(item.date)}`, `Select session ${formatDate(item.date)}`)} disabled={!item.available} checked={item.available && !excludedDates.includes(item.date)} onChange={(event) => toggleDate(item.date, event.target.checked)} />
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
                {(paymentState.error || checkoutState.error) && (
                  <Alert
                    type="error"
                    title={getErrorMessage(paymentState.error ?? checkoutState.error, language)}
                  />
                )}
                <div className={styles.actions}>
                  <Button
                    type="primary"
                    htmlType="submit"
                    loading={paymentState.isLoading || checkoutState.isLoading}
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
