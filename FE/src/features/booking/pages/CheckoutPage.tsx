import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { skipToken } from '@reduxjs/toolkit/query';
import {
  Alert,
  App,
  Button,
  Form,
  Input,
  Spin,
  Steps,
  Table,
  Typography,
  type TableColumnsType,
} from 'antd';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { baseApi } from '@/common/api/baseApi';
import {
  useLanguage,
  type Language,
  type LanguageValue,
} from '@/common/contexts/LanguageContext';
import { getSportLabel } from '@/common/i18n/labels';
import { translateValidationMessage } from '@/common/i18n/validation';
import { formatCurrency, formatDate } from '@/common/utils/format';
import {
  createBookingSchema,
  formatMinute,
  toVnParts,
  type CreateBookingInput,
  type PriceBreakdownItem,
} from '@sango/shared';
import { getErrorCode, getErrorMessage } from '@/common/api/errors';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { useMediaQuery } from '@/common/hooks/useMediaQuery';
import { FullPageSpinner } from '@/components/feedback/FullPageSpinner';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import { SportIcon } from '@/components/icons/SportIcon';
import styles from './CheckoutPage.module.css';
import {
  draftCleared,
  holdAttached,
  holdCleared,
  paymentSessionSaved,
  selectDraft,
  selectDraftHoldExpiresAt,
  selectDraftHoldId,
  selectDraftRange,
  selectDraftTotal,
} from '../model/bookingDraftSlice';
import { useCreateBookingMutation } from '../api/bookingApi';
import {
  useCreateHoldMutation,
  useDeleteHoldMutation,
  useGetHoldPaymentQuery,
} from '../api/holdApi';
import { useGetPaymentStatusQuery } from '../api/paymentApi';
import { CheckoutPaymentStep } from '../components/CheckoutPaymentStep';
import { useQuotePriceMutation } from '@/features/pricing/api/pricingApi';
import { availabilityApi } from '@/features/availability/api/availabilityApi';
import { selectCurrentUser } from '@/features/auth/model/authSlice';

type CheckoutFormValues = Pick<CreateBookingInput, 'contactPhone' | 'note'>;
const contactSchema = createBookingSchema.innerType().pick({ contactPhone: true, note: true });

function formatSlotRange(startAt: string, endAt: string): string {
  const start = toVnParts(new Date(startAt));
  const end = toVnParts(new Date(endAt));
  const endMinute = end.minuteOfDay + (end.dateStr !== start.dateStr ? 1440 : 0);
  return `${formatMinute(start.minuteOfDay)} – ${formatMinute(endMinute)}`;
}

function formatCountdown(ms: number): string {
  if (ms <= 0) return '00:00';
  const totalSeconds = Math.ceil(ms / 1000);
  const mm = Math.floor(totalSeconds / 60);
  const ss = totalSeconds % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function PriceSlot({ item }: { item: PriceBreakdownItem }) {
  const interval = formatSlotRange(item.startAt, item.endAt);
  return (
    <div className={styles.priceSlot}>
      <span className="num">{interval}</span>
      {item.label && item.label !== interval && (
        <Typography.Text type="secondary">{item.label}</Typography.Text>
      )}
    </div>
  );
}

const FALLBACK_LANGUAGE: Pick<LanguageValue, 'language' | 'tx'> = {
  language: 'vi' as Language,
  tx: (viText) => viText,
};

function useOptionalLanguage(): Pick<LanguageValue, 'language' | 'tx'> {
  try {
    return useLanguage();
  } catch {
    return FALLBACK_LANGUAGE;
  }
}

export default function CheckoutPage() {
  const { language, tx } = useOptionalLanguage();
  const { message } = App.useApp();
  const mobile = useMediaQuery('(max-width: 991px)');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const dispatch = useAppDispatch();
  const draft = useAppSelector(selectDraft);
  const holdId = useAppSelector(selectDraftHoldId);
  const holdExpiresAt = useAppSelector(selectDraftHoldExpiresAt);
  const draftTotal = useAppSelector(selectDraftTotal);
  const draftRange = useAppSelector(selectDraftRange);
  const currentUser = useAppSelector(selectCurrentUser);

  const [createBooking, { isLoading: isBooking }] = useCreateBookingMutation();
  const [createHold, { isLoading: isCreatingHold }] = useCreateHoldMutation();
  const [deleteHold] = useDeleteHoldMutation();
  const [quotePrice, { data: quote, isLoading: isQuoting }] = useQuotePriceMutation();

  const [countdown, setCountdown] = useState<number>(0);
  const [holdExpired, setHoldExpired] = useState(false);
  const [paymentContact, setPaymentContact] = useState<CheckoutFormValues | null>(() =>
    draft.contact
      ? { contactPhone: draft.contact.contactPhone, note: draft.contact.note ?? '' }
      : null,
  );
  const [resumingPaymentCode] = useState<string | null>(() => draft.paymentCode ?? null);
  const [paymentConflict, setPaymentConflict] = useState<string>();
  const resumePaymentQuery = useGetPaymentStatusQuery(resumingPaymentCode ?? skipToken, {
    refetchOnMountOrArgChange: true,
  });
  const isCheckingResumedPayment =
    Boolean(resumingPaymentCode) &&
    (resumePaymentQuery.isLoading ||
      (resumePaymentQuery.currentData?.status === 'PAID' &&
        Boolean(resumePaymentQuery.currentData.bookingId)));

  const paymentRequested = searchParams.get('step') === 'payment';
  const showingPayment = paymentRequested && paymentContact !== null;
  const holdDeadline =
    holdExpiresAt && draftRange
      ? Math.min(Date.parse(holdExpiresAt), Date.parse(draftRange.startAt))
      : null;
  const paymentQuery = useGetHoldPaymentQuery(
    !isCheckingResumedPayment && showingPayment && holdId && paymentContact
      ? { id: holdId, contact: paymentContact }
      : skipToken,
    { refetchOnMountOrArgChange: true },
  );
  const payment =
    paymentQuery.isError || paymentQuery.isFetching ? undefined : paymentQuery.currentData;
  const paymentHoldExpired = getErrorCode(paymentQuery.error) === 'HOLD_EXPIRED';
  useDocumentTitle(
    showingPayment
      ? tx('Thanh toán chuyển khoản', 'Bank transfer payment')
      : tx('Xác nhận đặt sân', 'Confirm booking'),
  );

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const holdIdRef = useRef<string | null>(holdId);
  const bookingSucceededRef = useRef(false);
  const finalizingRef = useRef(false);
  const mountedRef = useRef(false);

  const openBooking = useCallback(
    (id: string) => {
      if (bookingSucceededRef.current) return;
      bookingSucceededRef.current = true;
      dispatch(draftCleared());
      dispatch(baseApi.util.invalidateTags(['Booking', 'Availability']));
      void message.success(tx('Đã đặt sân', 'Booking submitted'));
      navigate(`/me/bookings/${id}`, { replace: true, viewTransition: true });
    },
    [dispatch, message, navigate, tx],
  );

  useEffect(() => {
    holdIdRef.current = holdId;
  }, [holdId]);

  useEffect(() => {
    const resumed = resumePaymentQuery.currentData;
    if (resumed?.status === 'PAID' && resumed.bookingId) {
      openBooking(resumed.bookingId);
    }
  }, [resumePaymentQuery.currentData, openBooking]);

  useEffect(() => {
    const code = payment?.vietQr?.code;
    if (code && code !== draft.paymentCode) {
      dispatch(paymentSessionSaved({ paymentCode: code }));
    }
  }, [payment?.vietQr?.code, draft.paymentCode, dispatch]);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<CheckoutFormValues>({
    resolver: zodResolver(contactSchema),
    defaultValues: {
      contactPhone: draft.contact?.contactPhone ?? currentUser?.phone ?? '',
      note: draft.contact?.note ?? '',
    },
  });

  useEffect(() => {
    if (paymentRequested && !paymentContact) {
      const next = new URLSearchParams(searchParams);
      next.delete('step');
      setSearchParams(next, { replace: true });
    }
  }, [paymentRequested, paymentContact, searchParams, setSearchParams]);

  useEffect(() => {
    if (!isCheckingResumedPayment && !bookingSucceededRef.current && (!draft.court || draft.slots.length === 0)) {
      navigate('/venues', { replace: true, viewTransition: true });
    }
  }, [draft, isCheckingResumedPayment, navigate]);

  // Quote price khi có đủ thông tin
  useEffect(() => {
    if (draft.court && draftRange) {
      quotePrice({
        courtId: draft.court.id,
        startAt: draftRange.startAt,
        endAt: draftRange.endAt,
      });
    }
  }, [draft.court, draftRange, quotePrice]);

  // Countdown hold
  useEffect(() => {
    if (holdDeadline === null) return;

    const tick = () => {
      const remaining = holdDeadline - Date.now();
      if (remaining <= 0) {
        setCountdown(0);
        setHoldExpired(true);
        if (intervalRef.current) clearInterval(intervalRef.current);
      } else {
        setCountdown(remaining);
      }
    };

    tick();
    intervalRef.current = setInterval(tick, 1000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [holdDeadline]);

  // StrictMode replays setup/cleanup synchronously. Release only after a real exit.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const exitingHoldId = holdIdRef.current;
      queueMicrotask(() => {
        if (!mountedRef.current && exitingHoldId && !bookingSucceededRef.current) {
          void deleteHold(exitingHoldId);
          dispatch(holdCleared());
        }
      });
    };
  }, [deleteHold, dispatch]);

  const beginPayment = async (values: CheckoutFormValues) => {
    if (!draft.court || !draftRange || holdExpired) return;
    if (!holdId) {
      try {
        const hold = await createHold({ courtId: draft.court.id, ...draftRange }).unwrap();
        if (!mountedRef.current) {
          void deleteHold(hold.id);
          return;
        }
        holdIdRef.current = hold.id;
        dispatch(holdAttached({ holdId: hold.id, holdExpiresAt: hold.expiresAt }));
      } catch (error) {
        void message.error(getErrorMessage(error, language));
        dispatch(availabilityApi.util.invalidateTags(['Availability']));
        return;
      }
    }
    dispatch(
      paymentSessionSaved({
        contact: {
          contactPhone: values.contactPhone,
          note: values.note || undefined,
        },
      }),
    );
    setPaymentContact(values);
    setPaymentConflict(undefined);
    const next = new URLSearchParams(searchParams);
    next.set('step', 'payment');
    setSearchParams(next);
  };

  const confirmPayment = async () => {
    if (
      !draft.court ||
      !draftRange ||
      !payment ||
      payment.vietQr?.automatic ||
      !paymentContact ||
      !holdId ||
      holdExpired ||
      paymentConflict ||
      finalizingRef.current
    )
      return;
    if (holdDeadline !== null && Date.now() >= holdDeadline) {
      setHoldExpired(true);
      return;
    }

    finalizingRef.current = true;
    try {
      const booking = await createBooking({
        courtId: draft.court.id,
        startAt: draftRange.startAt,
        endAt: draftRange.endAt,
        contactPhone: paymentContact.contactPhone,
        note: paymentContact.note || undefined,
        holdId,
        expectedTotalPrice: payment.totalPrice,
        paymentCode: payment.vietQr?.code,
      }).unwrap();

      bookingSucceededRef.current = true;
      dispatch(draftCleared());
      void message.success(tx('Đã đặt sân', 'Booking submitted'));
      navigate(`/me/bookings/${booking.id}`, { replace: true, viewTransition: true });
    } catch (err: unknown) {
      const code = getErrorCode(err);
      if (code === 'HOLD_EXPIRED') {
        setHoldExpired(true);
        void message.error(
          tx(
            'Giữ chỗ đã hết hạn hoặc không còn tồn tại. Vui lòng chọn lại khung giờ.',
            'Your hold has expired or is no longer valid. Please select time slots again.',
          ),
        );
      } else if (code === 'SLOT_ALREADY_BOOKED') {
        void message.error(
          tx(
            'Khung giờ vừa bị đặt bởi người khác. Vui lòng chọn lại.',
            'This time slot was just booked by someone else. Please choose again.',
          ),
        );
      } else if (code === 'CONFLICT') {
        setPaymentConflict(getErrorMessage(err, language));
      } else {
        void message.error(getErrorMessage(err, language));
      }
      if (
        code === 'HOLD_EXPIRED' ||
        code === 'SLOT_ALREADY_BOOKED' ||
        code === 'SLOT_UNAVAILABLE'
      ) {
        dispatch(availabilityApi.util.invalidateTags(['Availability']));
      }
    } finally {
      finalizingRef.current = false;
    }
  };

  const handleChooseAgain = () => {
    dispatch(availabilityApi.util.invalidateTags(['Availability']));
    if (showingPayment && draft.venue?.slug) {
      navigate(`/venues/${draft.venue.slug}`, { replace: true, viewTransition: true });
      return;
    }
    navigate(-1);
  };

  if (isCheckingResumedPayment || !draft.court || draft.slots.length === 0) {
    return <FullPageSpinner />;
  }

  const { venue, court, slots } = draft;
  const checkoutExpired = holdExpired || paymentHoldExpired;
  const expiryNotice = holdExpiresAt && (
    <Alert
      type={checkoutExpired ? 'error' : 'warning'}
      showIcon
      className={styles.countdownAlert}
      aria-live={checkoutExpired ? 'assertive' : 'off'}
      title={
        checkoutExpired ? (
          tx(
            'Thời gian giữ chỗ đã hết. Vui lòng chọn lại khung giờ.',
            'Your hold time has expired. Please select time slots again.',
          )
        ) : (
          <span className={styles.countdownTitle}>
            <span>{tx('Thời gian giữ chỗ còn lại:', 'Hold time remaining:')}</span>
            <strong className={`num ${countdown <= 60_000 ? styles.countdownUrgent : ''}`}>
              {formatCountdown(countdown)}
            </strong>
          </span>
        )
      }
      action={
        checkoutExpired ? (
          <Button onClick={handleChooseAgain}>
            {tx('Chọn lại khung', 'Choose slots again')}
          </Button>
        ) : undefined
      }
      data-testid="hold-countdown"
    />
  );

  if (showingPayment) {
    const paymentError =
      paymentQuery.isError && !paymentHoldExpired
        ? getErrorMessage(paymentQuery.error, language)
        : undefined;
    return (
      <CheckoutPaymentStep
        venueName={venue?.name ?? tx('Cụm sân', 'Venue')}
        courtName={court.name}
        expiryNotice={expiryNotice}
        payment={payment}
        error={paymentConflict ?? paymentError}
        onRetry={paymentError && !checkoutExpired ? () => void paymentQuery.refetch() : undefined}
        blocked={Boolean(paymentConflict)}
        expired={checkoutExpired}
        loading={isBooking}
        onBack={() => {
          if (paymentHoldExpired) setHoldExpired(true);
          navigate(-1);
        }}
        onConfirm={() => void confirmPayment()}
        onPaid={openBooking}
      />
    );
  }

  const startVnParts = draftRange ? toVnParts(new Date(draftRange.startAt)) : null;
  const dateLabel = startVnParts ? formatDate(startVnParts.dateStr) : '';
  const timeLabel = draftRange ? formatSlotRange(draftRange.startAt, draftRange.endAt) : '';

  const breakdownColumns: TableColumnsType<PriceBreakdownItem> = [
    {
      title: tx('Khung giờ', 'Time slot'),
      key: 'time',
      render: (_value: unknown, item) => <PriceSlot item={item} />,
    },
    {
      title: tx('Giá thuê', 'Price'),
      dataIndex: 'price',
      key: 'price',
      align: 'right',
      render: (v: number) => <span className="num">{formatCurrency(v)}</span>,
    },
  ];

  // PriceBreakdownItem: { startAt, endAt, price, label }
  const breakdownData = quote?.breakdown ?? slots;

  const displayTotal = quote?.total ?? draftTotal;

  return (
    <div className={`${styles.page} ${styles.reviewPage}`}>
      <PageHeader
        title={tx('Xác nhận đặt sân', 'Confirm booking')}
        description={tx(
          'Kiểm tra lịch chơi và thông tin liên hệ trước khi xác nhận.',
          'Review your schedule and contact details before confirming.',
        )}
      />
      <Steps
        className={styles.steps}
        size="small"
        current={0}
        items={[
          { title: tx('Thông tin đặt sân', 'Booking details') },
          { title: tx('Chuyển khoản & gửi đơn', 'Transfer & submit') },
        ]}
      />
      {expiryNotice && <div className={styles.expiryBanner}>{expiryNotice}</div>}
      <div className={styles.checkoutGrid}>
        <div className={styles.venueSection}>
          <Section
            title={tx('Thông tin sân', 'Venue details')}
            extra={
              <span className={styles.sportLabel}>{getSportLabel(court.sport, language)}</span>
            }
          >
            <div className={styles.venue}>
              <span className={styles.sportIcon}>
                <SportIcon sport={court.sport} size={24} decorative />
              </span>
              <div className={styles.venueName}>
                <strong>{venue?.name}</strong>
                <span>{tx(`Sân con: ${court.name}`, `Court: ${court.name}`)}</span>
              </div>
            </div>
            <dl className={styles.facts}>
              <div>
                <dt>{tx('Ngày chơi', 'Play date')}</dt>
                <dd className="num">{dateLabel}</dd>
              </div>
              <div>
                <dt>{tx('Khung giờ', 'Time slot')}</dt>
                <dd className="num">{timeLabel}</dd>
              </div>
              <div>
                <dt>{tx('Thời lượng', 'Duration')}</dt>
                <dd className="num">
                  {tx(
                    `${slots.length} giờ`,
                    slots.length === 1 ? '1 hr' : `${slots.length} hrs`,
                  )}
                </dd>
              </div>
            </dl>
          </Section>
        </div>

        <aside className={styles.priceAside}>
          <Section
            title={tx('Bảng giá', 'Price breakdown')}
            extra={
              isQuoting ? (
                <Spin size="small" aria-label={tx('Đang cập nhật giá', 'Updating price')} />
              ) : undefined
            }
          >
            {mobile ? (
              <ul
                className={styles.priceList}
                aria-label={tx('Giá thuê theo khung giờ', 'Price by time slot')}
              >
                {breakdownData.map((item) => (
                  <li key={item.startAt}>
                    <PriceSlot item={item} />
                    <span className="num">{formatCurrency(item.price)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <Table<PriceBreakdownItem>
                className={styles.priceTable}
                dataSource={breakdownData}
                columns={breakdownColumns}
                pagination={false}
                rowKey="startAt"
                size="middle"
              />
            )}
            <div className={styles.total}>
              <span>{tx('Tổng cộng', 'Total')}</span>
              <strong className="num">{formatCurrency(displayTotal)}</strong>
            </div>
          </Section>
        </aside>

        <div className={styles.contactSection}>
          <Section title={tx('Thông tin liên hệ', 'Contact information')}>
            <Form layout="vertical" onFinish={() => void handleSubmit(beginPayment)()}>
              <Form.Item
                label={tx('Số điện thoại liên hệ', 'Contact phone')}
                htmlFor="checkout-contact-phone"
                validateStatus={errors.contactPhone ? 'error' : ''}
                help={translateValidationMessage(errors.contactPhone?.message, language)}
                required
              >
                <Controller
                  name="contactPhone"
                  control={control}
                  render={({ field }) => (
                    <Input
                      {...field}
                      id="checkout-contact-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      size="large"
                      status={errors.contactPhone ? 'error' : undefined}
                      aria-invalid={Boolean(errors.contactPhone)}
                      placeholder="0912345678"
                    />
                  )}
                />
              </Form.Item>
              <Form.Item
                label={tx('Ghi chú', 'Note')}
                htmlFor="checkout-note"
                validateStatus={errors.note ? 'error' : ''}
                help={translateValidationMessage(errors.note?.message, language)}
              >
                <Controller
                  name="note"
                  control={control}
                  render={({ field }) => (
                    <Input.TextArea
                      {...field}
                      id="checkout-note"
                      rows={3}
                      maxLength={500}
                      showCount
                      status={errors.note ? 'error' : undefined}
                      aria-invalid={Boolean(errors.note)}
                      placeholder={tx(
                        'Yêu cầu đặc biệt (nếu có)…',
                        'Special requests (optional)…',
                      )}
                    />
                  )}
                />
              </Form.Item>
              <div className={styles.actions}>
                <Button
                  type="primary"
                  size="large"
                  htmlType="submit"
                  loading={isCreatingHold}
                  disabled={holdExpired || isBooking}
                  data-testid="submit-booking"
                >
                  {tx('Tiếp tục thanh toán', 'Continue to payment')}
                </Button>
                <Button
                  size="large"
                  onClick={handleChooseAgain}
                  disabled={isCreatingHold || isBooking}
                  data-testid="choose-again"
                >
                  {tx('Chọn lại khung', 'Choose slots again')}
                </Button>
              </div>
            </Form>
          </Section>
        </div>
      </div>
    </div>
  );
}
