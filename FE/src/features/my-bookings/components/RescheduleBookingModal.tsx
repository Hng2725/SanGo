import { Alert, App, Button, Col, Form, Input, Modal, Row, Select, Space, Spin, Typography } from 'antd';
import {
  MAX_SLOTS_PER_BOOKING,
  SLOT_MINUTES,
  formatMinute,
  rescheduleBookingSchema,
  toVnParts,
  vnDateMinuteToUtc,
  type BookingDetailDto,
} from '@sango/shared';
import { useEffect, useMemo, useState } from 'react';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { translateValidationMessage } from '@/common/i18n/validation';
import { formatCurrency, formatDateTime } from '@/common/utils/format';
import { useQuotePriceMutation } from '@/features/pricing';
import { useRescheduleBookingMutation } from '../api/myBookingsApi';

export interface RescheduleBookingModalProps {
  booking: BookingDetailDto;
  open: boolean;
  onClose: () => void;
}

const START_HOUR_OPTIONS = Array.from({ length: 24 }, (_, hour) => ({
  value: hour * SLOT_MINUTES,
  label: formatMinute(hour * SLOT_MINUTES),
}));

function listEndTimeOptions(startMinute: number) {
  return Array.from({ length: MAX_SLOTS_PER_BOOKING }, (_, index) => {
    const minute = startMinute + (index + 1) * SLOT_MINUTES;
    return {
      value: minute,
      label: formatMinute(minute),
    };
  });
}

function deriveInitialBookingSchedule(startAt: string, endAt: string) {
  const startParts = toVnParts(new Date(startAt));
  const rawDuration = Math.round((Date.parse(endAt) - Date.parse(startAt)) / 60_000);
  const clampedDuration = Math.max(
    SLOT_MINUTES,
    Math.min(
      MAX_SLOTS_PER_BOOKING * SLOT_MINUTES,
      Math.round(rawDuration / SLOT_MINUTES) * SLOT_MINUTES,
    ),
  );
  return {
    dateStr: startParts.dateStr,
    startMinute: startParts.minuteOfDay,
    endMinute: startParts.minuteOfDay + clampedDuration,
  };
}

interface RescheduleBookingFormProps {
  booking: BookingDetailDto;
  onClose: () => void;
}

function RescheduleBookingForm({ booking, onClose }: RescheduleBookingFormProps) {
  const { message } = App.useApp();
  const { language, tx } = useLanguage();
  const [rescheduleBooking, { isLoading }] = useRescheduleBookingMutation();
  const [quotePrice] = useQuotePriceMutation();

  const [todayStr] = useState(() => toVnParts(new Date()).dateStr);
  const [initial] = useState(() => deriveInitialBookingSchedule(booking.startAt, booking.endAt));
  const [dateStr, setDateStr] = useState(initial.dateStr);
  const [startMinute, setStartMinute] = useState(initial.startMinute);
  const [endMinute, setEndMinute] = useState(initial.endMinute);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [quoteState, setQuoteState] = useState<{
    key: string;
    total: number | null;
    error: string | null;
  } | null>(null);

  const isPaidOrConfirmed =
    booking.status === 'CONFIRMED' || booking.payment?.status === 'PAID';
  const isUnchanged =
    dateStr === initial.dateStr &&
    startMinute === initial.startMinute &&
    endMinute === initial.endMinute;

  const candidateRange = useMemo(() => {
    if (!dateStr || isUnchanged) return null;
    try {
      const startAt = vnDateMinuteToUtc(dateStr, startMinute).toISOString();
      const endAt = vnDateMinuteToUtc(dateStr, endMinute).toISOString();
      const parsed = rescheduleBookingSchema.safeParse({ startAt, endAt });
      return parsed.success ? { startAt: parsed.data.startAt, endAt: parsed.data.endAt } : null;
    } catch {
      return null;
    }
  }, [dateStr, endMinute, isUnchanged, startMinute]);

  const candidateKey = candidateRange
    ? `${candidateRange.startAt}|${candidateRange.endAt}`
    : null;

  useEffect(() => {
    if (!candidateKey || !candidateRange) return;
    let active = true;
    const request = quotePrice({
      courtId: booking.court.id,
      startAt: candidateRange.startAt,
      endAt: candidateRange.endAt,
    });
    request
      .unwrap()
      .then((result) => {
        if (active) {
          setQuoteState({ key: candidateKey, total: result.total, error: null });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setQuoteState({
            key: candidateKey,
            total: null,
            error: getErrorMessage(error, language),
          });
        }
      });

    return () => {
      active = false;
      request.abort();
    };
  }, [booking.court.id, candidateKey, candidateRange, language, quotePrice]);

  const isQuoteFresh = candidateKey !== null && quoteState?.key === candidateKey;
  const isQuoting = candidateKey !== null && !isQuoteFresh;
  const quotedTotal = isQuoteFresh ? quoteState.total : null;
  const quoteError = isQuoteFresh ? quoteState.error : null;
  const priceDiff = quotedTotal !== null ? quotedTotal - booking.totalPrice : 0;
  const isPriceMismatch = isPaidOrConfirmed && quotedTotal !== null && priceDiff !== 0;

  const endTimeOptions = listEndTimeOptions(startMinute);

  const selectStartMinute = (nextStart: number) => {
    const currentDuration = Math.max(
      SLOT_MINUTES,
      Math.min(MAX_SLOTS_PER_BOOKING * SLOT_MINUTES, endMinute - startMinute),
    );
    setStartMinute(nextStart);
    setEndMinute(nextStart + currentDuration);
    setErrorMessage(null);
  };

  const submitReschedule = async () => {
    if (!dateStr) {
      setErrorMessage(tx('Vui lòng chọn ngày chơi mới', 'Please select a new play date'));
      return;
    }
    if (isUnchanged) {
      setErrorMessage(
        tx('Khung giờ mới trùng với lịch hiện tại', 'New schedule matches the current schedule'),
      );
      return;
    }
    if (isPriceMismatch) {
      return;
    }

    let startAt: string;
    let endAt: string;
    try {
      startAt = vnDateMinuteToUtc(dateStr, startMinute).toISOString();
      endAt = vnDateMinuteToUtc(dateStr, endMinute).toISOString();
    } catch {
      setErrorMessage(tx('Ngày hoặc khung giờ không hợp lệ', 'Invalid date or time slot'));
      return;
    }

    const parsed = rescheduleBookingSchema.safeParse({ startAt, endAt });
    if (!parsed.success) {
      const issueMessage = parsed.error.issues[0]?.message;
      setErrorMessage(
        translateValidationMessage(issueMessage, language) ??
          issueMessage ??
          tx('Khung giờ không hợp lệ', 'Invalid time slot'),
      );
      return;
    }

    setErrorMessage(null);
    try {
      await rescheduleBooking({ id: booking.id, input: parsed.data }).unwrap();
      message.success(tx('Đã đổi giờ đặt sân', 'Booking rescheduled'));
      onClose();
    } catch (error: unknown) {
      setErrorMessage(getErrorMessage(error, language));
    }
  };

  return (
    <Form layout="vertical" onFinish={() => void submitReschedule()}>
      <Typography.Paragraph type="secondary" style={{ marginBottom: 16 }}>
        {booking.venue.name} · {booking.court.name}
        <br />
        {tx(
          `Lịch hiện tại: ${formatDateTime(booking.startAt)} – ${formatDateTime(booking.endAt)} · ${formatCurrency(booking.totalPrice)}`,
          `Current schedule: ${formatDateTime(booking.startAt)} – ${formatDateTime(booking.endAt)} · ${formatCurrency(booking.totalPrice)}`,
        )}
      </Typography.Paragraph>

      {errorMessage && (
        <Alert
          type="error"
          showIcon
          title={errorMessage}
          style={{ marginBottom: 16 }}
        />
      )}

      <Form.Item
        label={tx('Ngày chơi mới', 'New play date')}
        htmlFor="reschedule-date"
        required
      >
        <Input
          id="reschedule-date"
          type="date"
          min={todayStr}
          value={dateStr}
          onChange={(event) => {
            setDateStr(event.target.value);
            setErrorMessage(null);
          }}
        />
      </Form.Item>

      <Row gutter={12}>
        <Col xs={24} sm={12}>
          <Form.Item
            label={tx('Giờ bắt đầu', 'Start time')}
            htmlFor="reschedule-start"
            required
          >
            <Select
              id="reschedule-start"
              aria-label={tx('Giờ bắt đầu', 'Start time')}
              value={startMinute}
              onChange={selectStartMinute}
              options={START_HOUR_OPTIONS}
              style={{ width: '100%' }}
            />
          </Form.Item>
        </Col>
        <Col xs={24} sm={12}>
          <Form.Item
            label={tx('Giờ kết thúc', 'End time')}
            htmlFor="reschedule-end"
            required
          >
            <Select
              id="reschedule-end"
              aria-label={tx('Giờ kết thúc', 'End time')}
              value={endMinute}
              onChange={(value) => {
                setEndMinute(value);
                setErrorMessage(null);
              }}
              options={endTimeOptions}
              style={{ width: '100%' }}
            />
          </Form.Item>
        </Col>
      </Row>

      {isQuoting && (
        <div style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Spin size="small" />
          <Typography.Text type="secondary">
            {tx('Đang kiểm tra giá khung giờ mới...', 'Checking new slot price...')}
          </Typography.Text>
        </div>
      )}

      {!isQuoting && quotedTotal !== null && isPriceMismatch && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title={tx(
            `Chênh lệch giá: ${priceDiff > 0 ? '+' : ''}${formatCurrency(priceDiff)}`,
            `Price difference: ${priceDiff > 0 ? '+' : ''}${formatCurrency(priceDiff)}`,
          )}
          description={tx(
            `Giá khung giờ mới là ${formatCurrency(quotedTotal)} (đơn hiện tại: ${formatCurrency(booking.totalPrice)}). Đơn đã xác nhận/đã thanh toán chỉ hỗ trợ tự đổi sang khung cùng mức giá. Vui lòng chọn khung cùng giá hoặc hủy đơn và đặt lại.`,
            `New slot costs ${formatCurrency(quotedTotal)} (current booking: ${formatCurrency(booking.totalPrice)}). Confirmed/paid bookings can only self-reschedule to an equal-price slot. Please choose an equal-price slot or cancel and rebook.`,
          )}
        />
      )}

      {!isQuoting && quotedTotal !== null && !isPriceMismatch && (
        <Alert
          type={isPaidOrConfirmed ? 'success' : 'info'}
          showIcon
          style={{ marginBottom: 16 }}
          title={
            isPaidOrConfirmed
              ? tx(
                  `Cùng mức giá (${formatCurrency(quotedTotal)}) — có thể đổi giờ ngay.`,
                  `Same price (${formatCurrency(quotedTotal)}) — ready to reschedule.`,
                )
              : tx(
                  `Giá mới dự kiến: ${formatCurrency(quotedTotal)}${priceDiff !== 0 ? ` (${priceDiff > 0 ? '+' : ''}${formatCurrency(priceDiff)})` : ''}`,
                  `Estimated new total: ${formatCurrency(quotedTotal)}${priceDiff !== 0 ? ` (${priceDiff > 0 ? '+' : ''}${formatCurrency(priceDiff)})` : ''}`,
                )
          }
        />
      )}

      {!isQuoting && quoteError && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title={quoteError}
        />
      )}

      <Typography.Paragraph type="secondary" style={{ marginBottom: 16, fontSize: 13 }}>
        {isPaidOrConfirmed
          ? tx(
              `Tối đa ${MAX_SLOTS_PER_BOOKING} khung giờ liên tiếp (60 phút/khung). Đơn đã xác nhận/đã thanh toán chỉ được tự đổi sang khung cùng mức giá và trước hạn hủy của sân.`,
              `Up to ${MAX_SLOTS_PER_BOOKING} consecutive hourly slots. Confirmed/paid bookings can only self-reschedule to an equal-price slot before the venue cancellation deadline.`,
            )
          : tx(
              `Tối đa ${MAX_SLOTS_PER_BOOKING} khung giờ liên tiếp (60 phút/khung). Giá đơn chưa thanh toán sẽ được tính lại theo khung giờ mới.`,
              `Up to ${MAX_SLOTS_PER_BOOKING} consecutive hourly slots. Unpaid booking total will be recalculated for the new time slot.`,
            )}
      </Typography.Paragraph>

      <Space
        orientation="horizontal"
        style={{ width: '100%', justifyContent: 'flex-end' }}
      >
        <Button onClick={onClose} disabled={isLoading}>
          {tx('Đóng', 'Close')}
        </Button>
        <Button
          type="primary"
          htmlType="submit"
          loading={isLoading}
          disabled={isUnchanged || isQuoting || isPriceMismatch}
        >
          {tx('Xác nhận đổi giờ', 'Confirm reschedule')}
        </Button>
      </Space>
    </Form>
  );
}

export function RescheduleBookingModal({ booking, open, onClose }: RescheduleBookingModalProps) {
  const { tx } = useLanguage();

  return (
    <Modal
      title={tx('Đổi giờ đặt sân', 'Reschedule booking')}
      open={open}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
    >
      {open && (
        <RescheduleBookingForm
          key={`${booking.id}-${booking.startAt}-${booking.endAt}`}
          booking={booking}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}