import { useState } from 'react';
import { Alert, App, Button, Form, Modal, Select } from 'antd';
import { ToolOutlined } from '@ant-design/icons';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  createWalkInBookingSchema,
  formatMinute,
  MAX_SLOTS_PER_BOOKING,
  toVnParts,
  type AvailabilitySlot,
  type CreateWalkInBookingInput,
  type Sport,
} from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { getSportLabel } from '@/common/i18n/labels';
import { formatCurrency, formatDate } from '@/common/utils/format';
import { RHFInput, RHFTextArea } from '@/components/forms/RHFFields';
import { useCreateWalkInBookingMutation } from '@/features/booking';
import styles from './WalkInBookingModal.module.css';

export interface WalkInTarget {
  court: { id: string; name: string; sport: Sport };
  /** Các khung AVAILABLE liên tiếp bắt đầu từ khung được chọn */
  slots: AvailabilitySlot[];
}

interface WalkInBookingModalProps {
  target: WalkInTarget | null;
  onClose: () => void;
  onOpenMaintenance: (courtId: string) => void;
}

function formatSlotInterval(startAt: string, endAt: string): { dateLabel: string; timeLabel: string } {
  const start = toVnParts(new Date(startAt));
  const end = toVnParts(new Date(endAt));
  const endMinute = end.minuteOfDay + (end.dateStr !== start.dateStr ? 1440 : 0);
  return {
    dateLabel: formatDate(start.dateStr),
    timeLabel: `${formatMinute(start.minuteOfDay)} – ${formatMinute(endMinute)}`,
  };
}

function WalkInBookingForm({
  target,
  onClose,
  onOpenMaintenance,
}: {
  target: WalkInTarget;
  onClose: () => void;
  onOpenMaintenance: (courtId: string) => void;
}) {
  const { language, tx } = useLanguage();
  const { message } = App.useApp();
  const [createWalkInBooking, { isLoading }] = useCreateWalkInBookingMutation();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const availableSlots = target.slots.slice(0, MAX_SLOTS_PER_BOOKING);
  const firstSlot = availableSlots[0];
  const [slotCount, setSlotCount] = useState(1);
  const selectedSlots = availableSlots.slice(0, slotCount);
  const lastSlot = selectedSlots[selectedSlots.length - 1] ?? firstSlot;

  const { control, handleSubmit, setValue } = useForm<CreateWalkInBookingInput>({
    resolver: zodResolver(createWalkInBookingSchema),
    defaultValues: {
      courtId: target.court.id,
      startAt: firstSlot.startAt,
      endAt: firstSlot.endAt,
      customerName: '',
      contactPhone: '',
      note: '',
    },
  });

  const estimatedTotal = selectedSlots.reduce((sum, slot) => sum + (slot.price ?? 0), 0);
  const hasAllPrices = selectedSlots.every((slot) => slot.price !== null);
  const { dateLabel, timeLabel } = formatSlotInterval(firstSlot.startAt, lastSlot.endAt);

  const changeDuration = (nextCount: number) => {
    setSlotCount(nextCount);
    const nextEnd = availableSlots[nextCount - 1]?.endAt ?? firstSlot.endAt;
    setValue('endAt', nextEnd, { shouldValidate: true });
  };

  const submitWalkIn = async (values: CreateWalkInBookingInput) => {
    setSubmitError(null);
    try {
      await createWalkInBooking({
        ...values,
        note: values.note?.trim() || undefined,
      }).unwrap();
      void message.success(tx('Đã tạo đơn khách vãng lai', 'Walk-in booking created'));
      onClose();
    } catch (error: unknown) {
      setSubmitError(getErrorMessage(error, language));
    }
  };

  return (
    <Form layout="vertical" component="form" onSubmitCapture={handleSubmit(submitWalkIn)}>
      <div className={styles.summary}>
        <div className={styles.summaryItem}>
          <span className={styles.summaryLabel}>{tx('Sân con', 'Court')}</span>
          <span className={styles.summaryValue}>
            {target.court.name} · {getSportLabel(target.court.sport, language)}
          </span>
        </div>
        <div className={styles.summaryItem}>
          <span className={styles.summaryLabel}>{tx('Ngày chơi', 'Play date')}</span>
          <span className={styles.summaryValue}>{dateLabel}</span>
        </div>
        <div className={styles.summaryItem}>
          <span className={styles.summaryLabel}>{tx('Khung giờ', 'Time slot')}</span>
          <span className={styles.summaryValue}>{timeLabel}</span>
        </div>
        <div className={styles.summaryItem}>
          <span className={styles.summaryLabel}>{tx('Tạm tính', 'Estimated total')}</span>
          <span className={styles.summaryPrice}>
            {hasAllPrices ? formatCurrency(estimatedTotal) : '—'}
          </span>
        </div>
      </div>

      {availableSlots.length > 1 && (
        <Form.Item label={tx('Thời lượng', 'Duration')} htmlFor="walkin-duration">
          <Select<number>
            id="walkin-duration"
            size="large"
            value={slotCount}
            onChange={changeDuration}
            options={availableSlots.map((_, index) => {
              const hours = index + 1;
              return {
                value: hours,
                label: tx(`${hours} giờ`, hours === 1 ? '1 hour' : `${hours} hours`),
              };
            })}
          />
        </Form.Item>
      )}

      {submitError && (
        <Alert type="error" showIcon className={styles.errorAlert} title={submitError} />
      )}

      <RHFInput
        control={control}
        name="customerName"
        label={tx('Tên khách hàng', 'Customer name')}
        placeholder={tx('Nguyễn Văn A', 'John Doe')}
        required
      />
      <RHFInput
        control={control}
        name="contactPhone"
        label={tx('Số điện thoại liên hệ', 'Contact phone')}
        placeholder="0901234567"
        autoComplete="tel"
        required
      />
      <RHFTextArea
        control={control}
        name="note"
        label={tx('Ghi chú', 'Note')}
        placeholder={tx('Đặt qua điện thoại, khách quen…', 'Phone booking, regular customer…')}
      />

      <div className={styles.footer}>
        <Button
          type="text"
          icon={<ToolOutlined aria-hidden="true" />}
          disabled={isLoading}
          onClick={() => {
            onClose();
            onOpenMaintenance(target.court.id);
          }}
        >
          {tx('Khóa bảo trì', 'Lock maintenance')}
        </Button>
        <div className={styles.footerActions}>
          <Button disabled={isLoading} onClick={onClose}>
            {tx('Hủy', 'Cancel')}
          </Button>
          <Button type="primary" htmlType="submit" loading={isLoading}>
            {tx('Tạo đơn khách vãng lai', 'Create walk-in booking')}
          </Button>
        </div>
      </div>
    </Form>
  );
}

export function WalkInBookingModal({
  target,
  onClose,
  onOpenMaintenance,
}: WalkInBookingModalProps) {
  const { tx } = useLanguage();
  const formKey = target ? `${target.court.id}:${target.slots[0]?.startAt ?? ''}` : 'closed';

  return (
    <Modal
      open={Boolean(target && target.slots.length > 0)}
      title={tx('Đặt sân cho khách vãng lai', 'Walk-in booking')}
      onCancel={onClose}
      footer={null}
      destroyOnHidden
      centered
      width={520}
    >
      {target && target.slots.length > 0 && (
        <WalkInBookingForm
          key={formKey}
          target={target}
          onClose={onClose}
          onOpenMaintenance={onOpenMaintenance}
        />
      )}
    </Modal>
  );
}