import { Alert, App, Button, Card, Empty, Modal, Skeleton, Space, Tag } from 'antd';
import { useState } from 'react';
import { formatMinute } from '@sango/shared';
import { Link } from 'react-router';
import { formatCurrency, formatDateTime } from '@/common/utils/format';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import {
  getBookingStatusLabel,
  getRecurringStatusLabel,
  getWeekdayLabel,
} from '@/common/i18n/labels';
import { CustomerPaymentStatus } from '@/features/booking';
import { useCancelRecurringMutation, useGetMyRecurringQuery } from '../api/recurringApi';

const weekdaysVi = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

export default function MyRecurringPage() {
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Lịch cố định', 'Recurring bookings'));
  const { message } = App.useApp();
  const result = useGetMyRecurringQuery();
  const [cancel, state] = useCancelRecurringMutation();
  const [selected, setSelected] = useState<string | null>(null);
  const submit = async () => {
    if (!selected) return;
    try {
      const response = await cancel(selected).unwrap();
      message.success(
        tx(
          `Đã hủy ${response.cancelledCount} đơn; ${response.skippedCount} đơn không còn trong hạn hủy.`,
          `Cancelled ${response.cancelledCount} bookings; ${response.skippedCount} bookings were past the cancellation deadline.`,
        ),
      );
      setSelected(null);
    } catch { /* Mutation error is rendered in the dialog. */ }
  };
  return (
    <>
      <h1>{tx('Lịch cố định hàng tuần', 'Weekly recurring bookings')}</h1>
      {result.isLoading && <Skeleton active />}
      {result.isError && <Alert type="error" title={getErrorMessage(result.error, language)} />}
      {result.data?.length === 0 && (
        <Empty description={tx('Chưa có lịch cố định.', 'No recurring bookings yet.')} />
      )}
      {result.data && (
        <Space orientation="vertical" style={{ width: '100%' }}>
          {result.data.map((series) => (
            <Card
              key={series.id}
              title={series.venue.name}
              extra={<Tag>{getRecurringStatusLabel(series.status, language)}</Tag>}
            >
              <p>
                {series.court.name} · {tx(`${series.weeks} tuần`, `${series.weeks} weeks`)} ·{' '}
                {tx(`${series.bookingStats.total} đơn`, `${series.bookingStats.total} bookings`)}
              </p>
              <p>
                {language === 'en'
                  ? getWeekdayLabel(series.dayOfWeek, language)
                  : weekdaysVi[series.dayOfWeek]}{' '}
                · {formatMinute(series.startMinute)} –{' '}
                {formatMinute(series.startMinute + series.slotCount * 60)}
              </p>
              <p>
                {getBookingStatusLabel('PENDING', language)}: {series.bookingStats.pending} ·{' '}
                {getBookingStatusLabel('CONFIRMED', language)}: {series.bookingStats.confirmed} ·{' '}
                {getBookingStatusLabel('COMPLETED', language)}: {series.bookingStats.completed} ·{' '}
                {getBookingStatusLabel('CANCELLED', language)}: {series.bookingStats.cancelled} ·{' '}
                {getBookingStatusLabel('REJECTED', language)}: {series.bookingStats.rejected}
              </p>
              <details>
                <summary>{tx('Xem từng buổi', 'View individual bookings')}</summary>
                <ul>
                  {(series.bookings ?? []).map((booking) => (
                    <li key={booking.id}>
                      <Link to={`/me/bookings/${booking.id}`}>{booking.code}</Link>
                      {' · '}
                      {formatDateTime(booking.startAt)} · {formatCurrency(booking.totalPrice)} ·{' '}
                      {getBookingStatusLabel(booking.status, language)}
                    </li>
                  ))}
                </ul>
              </details>
              {series.payment && (
                <p>
                  <CustomerPaymentStatus payment={series.payment} />
                  {' · '}{series.payment.transferContent ?? series.payment.code}
                </p>
              )}
              {series.status === 'ACTIVE' && (
                <Button danger onClick={() => { state.reset(); setSelected(series.id); }}>
                  {tx('Hủy chuỗi', 'Cancel series')}
                </Button>
              )}
            </Card>
          ))}
        </Space>
      )}
      <Modal
        title={tx('Hủy lịch cố định', 'Cancel recurring series')}
        open={Boolean(selected)}
        okText={tx('Xác nhận hủy', 'Confirm cancellation')}
        cancelText={tx('Đóng', 'Close')}
        confirmLoading={state.isLoading}
        onCancel={() => setSelected(null)}
        onOk={() => void submit()}
      >
        {state.isError && <Alert type="error" title={getErrorMessage(state.error, language)} />}
        {tx(
          'Các đơn còn được phép hủy sẽ được giải phóng.',
          'Eligible bookings within the cancellation window will be released.',
        )}
      </Modal>
    </>
  );
}
