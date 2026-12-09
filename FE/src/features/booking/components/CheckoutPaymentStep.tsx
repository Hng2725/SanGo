import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeftOutlined, CheckOutlined, CopyOutlined } from '@ant-design/icons';
import { Alert, App, Button, QRCode, Skeleton, Steps, Typography } from 'antd';
import type { CheckoutPaymentDto, VietQrPaymentDto } from '@sango/shared';
import {
  useLanguage,
  type Language,
  type LanguageValue,
} from '@/common/contexts/LanguageContext';
import { formatCurrency, formatDateTime } from '@/common/utils/format';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import styles from '../pages/CheckoutPage.module.css';
import { paymentApi, useGetPaymentStatusQuery } from '../api/paymentApi';
import { PaymentStatusBadge } from './PaymentStatusBadge';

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

interface CheckoutPaymentStepProps {
  venueName: string;
  courtName: string;
  expiryNotice: ReactNode;
  summary?: ReactNode;
  sendWithoutTransferLabel?: string;
  payment?: CheckoutPaymentDto;
  error?: string;
  onRetry?: () => void;
  blocked: boolean;
  expired: boolean;
  loading: boolean;
  onBack: () => void;
  onConfirm: () => void;
  onPaid: (bookingId: string) => void;
}

function revealPaymentStep(element: HTMLDivElement | null) {
  element?.scrollIntoView?.({ block: 'start' });
}

function VietQr({
  payment,
  expired,
  onPaid,
  bankDetails,
}: {
  payment: VietQrPaymentDto;
  expired: boolean;
  onPaid: (bookingId: string) => void;
  bankDetails: ReactNode;
}) {
  const { tx } = useOptionalLanguage();
  const { data: cached } = paymentApi.endpoints.getPaymentStatus.useQueryState(payment.code);
  const observedStatus = cached?.status ?? payment.status;
  const observedBookingId = cached?.bookingId ?? payment.bookingId;
  const isTerminal =
    observedStatus === 'MANUAL' ||
    observedStatus === 'EXPIRED' ||
    observedStatus === 'REVIEW' ||
    (observedStatus === 'PAID' && Boolean(observedBookingId));

  const { currentData, isError, isFetching, refetch } = useGetPaymentStatusQuery(payment.code, {
    skip: !payment.automatic,
    pollingInterval: !payment.automatic || isTerminal ? 0 : 5000,
    skipPollingIfUnfocused: true,
  });
  const status = currentData?.status ?? payment.status;
  const failureReason = currentData?.failureReason ?? payment.failureReason;
  const canScan = !expired && (status === 'PENDING' || status === 'MANUAL');
  const navigated = useRef(false);

  useEffect(() => {
    if (!payment.automatic || currentData?.status !== 'PAID' || !currentData.bookingId || navigated.current) return;
    navigated.current = true;
    onPaid(currentData.bookingId);
  }, [currentData, onPaid, payment.automatic]);

  return (
    <>
      <div className={styles.transferDetails}>
        {bankDetails}
        <figure className={styles.paymentQr}>
          {canScan && !payment.sandbox && (
            <QRCode
              value={payment.payload}
              type="svg"
              size={180}
              marginSize={4}
              color="#000"
              bgColor="#fff"
              role="img"
              aria-label={tx('Mã VietQR chuyển khoản', 'VietQR transfer code')}
            />
          )}
          <figcaption aria-live="polite">
            <PaymentStatusBadge status={status} />
            {payment.automatic && status === 'PAID' && !currentData?.bookingId && (
              <span className={styles.paymentResolution}>
                {tx('Đang hoàn tất đơn đặt sân.', 'Finalizing your booking.')}
              </span>
            )}
            {status === 'EXPIRED' && (
              <span className={styles.paymentResolution}>
                {tx(
                  'Nếu đã chuyển tiền, liên hệ chủ sân để đối soát.',
                  'If you have already transferred, contact the venue owner to reconcile.',
                )}
              </span>
            )}
          </figcaption>
        </figure>
      </div>
      {status === 'REVIEW' && (
        <Alert
          type="warning"
          showIcon
          className={styles.paymentAlert}
          title={tx(
            'Giao dịch cần chủ sân đối soát',
            'Transaction requires owner verification',
          )}
          description={
            <>
              <div>
                {tx(
                  'Nếu đã chuyển tiền, hãy liên hệ chủ sân và cung cấp mã thanh toán: ',
                  'If you have transferred, contact the venue owner and quote payment code: ',
                )}
                <Typography.Text strong code copyable>
                  {payment.code}
                </Typography.Text>
              </div>
              {failureReason && <div>{failureReason}</div>}
            </>
          }
        />
      )}
      {payment.automatic && isError && (
        <Alert
          type="error"
          showIcon
          className={styles.paymentAlert}
          title={tx(
            'Không thể kiểm tra trạng thái thanh toán.',
            'Unable to check payment status.',
          )}
          action={
            <Button size="small" loading={isFetching} onClick={() => void refetch()}>
              {tx('Kiểm tra lại', 'Check again')}
            </Button>
          }
        />
      )}
    </>
  );
}

export function CheckoutPaymentStep({
  venueName,
  courtName,
  expiryNotice,
  summary,
  sendWithoutTransferLabel,
  payment,
  error,
  onRetry,
  blocked,
  expired,
  loading,
  onBack,
  onConfirm,
  onPaid,
}: CheckoutPaymentStepProps) {
  const { tx } = useOptionalLanguage();
  const { message } = App.useApp();
  const [copiedKey, setCopiedKey] = useState<'account' | 'amount' | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transfer = payment?.transfer;
  const vietQr = payment?.vietQr;
  const automatic = Boolean(vietQr?.automatic);
  const isSandbox = Boolean(vietQr?.sandbox);
  const confirmButtonLabel =
    sendWithoutTransferLabel ??
    (transfer
      ? tx('Xác nhận thanh toán', 'Confirm payment')
      : tx('Gửi đơn đặt sân', 'Submit booking'));

  useEffect(
    () => () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    },
    [],
  );

  const copyValue = async (key: 'account' | 'amount', value: string, successLabel: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedKey(null), 2000);
      void message.success(successLabel);
    } catch {
      void message.warning(
        tx('Không thể sao chép tự động, vui lòng chép thủ công.', 'Unable to copy automatically.'),
      );
    }
  };

  return (
    <div className={`${styles.page} ${styles.paymentPage}`} ref={revealPaymentStep}>
      <PageHeader
        title={tx('Thanh toán chuyển khoản', 'Bank transfer payment')}
        description={`${venueName} — ${courtName}`}
      />
      <Steps
        className={styles.steps}
        size="small"
        current={1}
        items={[
          { title: tx('Thông tin đặt sân', 'Booking details') },
          { title: tx('Chuyển khoản & gửi đơn', 'Transfer & submit') },
        ]}
      />
      <div className={styles.sections}>
        {expiryNotice}
        <Section title={tx('Thông tin chuyển khoản', 'Bank transfer details')}>
          {error && (
            <Alert
              type="error"
              showIcon
              className={styles.paymentError}
              title={error}
              action={
                onRetry && (
                  <Button size="small" onClick={onRetry}>
                    {tx('Thử lại', 'Retry')}
                  </Button>
                )
              }
            />
          )}
          {expired && !automatic ? (
            <p className={styles.paymentHint}>
              {tx(
                'Nếu đã chuyển khoản, hãy liên hệ chủ sân trước khi đặt lại.',
                'If you have already transferred, please contact the venue owner before booking again.',
              )}
            </p>
          ) : !payment && !error ? (
            <Skeleton active paragraph={{ rows: 3 }} />
          ) : (
            payment && (
              <>
                {summary}
                <div className={styles.paymentTotal}>
                  <span>
                    {transfer
                      ? tx('Số tiền cần chuyển', 'Amount to transfer')
                      : tx('Tổng tiền đặt sân', 'Booking total')}
                  </span>
                  <div className={styles.copyValueRow}>
                    <strong className="num">{formatCurrency(payment.totalPrice)}</strong>
                    {transfer && !isSandbox && (
                      <Button
                        size="middle"
                        className={styles.copyButton}
                        data-copied={copiedKey === 'amount' ? 'true' : undefined}
                        icon={
                          copiedKey === 'amount' ? (
                            <CheckOutlined aria-hidden="true" />
                          ) : (
                            <CopyOutlined aria-hidden="true" />
                          )
                        }
                        aria-label={tx('Sao chép số tiền', 'Copy amount')}
                        onClick={() =>
                          void copyValue(
                            'amount',
                            String(payment.totalPrice),
                            tx('Đã sao chép số tiền', 'Amount copied'),
                          )
                        }
                      >
                        {copiedKey === 'amount'
                          ? tx('Đã chép', 'Copied')
                          : tx('Sao chép', 'Copy')}
                      </Button>
                    )}
                  </div>
                </div>
                {transfer ? (
                  <>
                    {isSandbox && (
                      <Alert
                        type="warning"
                        showIcon
                        title={tx('Thanh toán thử nghiệm SePay', 'SePay sandbox test payment')}
                        description={tx(
                          'Chỉ dùng giao dịch mô phỏng trên Sandbox. Không chuyển tiền vào tài khoản này.',
                          'Use simulated Sandbox transactions only. Do not transfer real money to this account.',
                        )}
                      />
                    )}
                    {(() => {
                      const bankDetails = (
                        <dl className={styles.bankDetails}>
                          <div>
                            <dt>{tx('Tên ngân hàng', 'Bank name')}</dt>
                            <dd>{transfer.bankName}</dd>
                          </div>
                          <div>
                            <dt>{tx('Số tài khoản', 'Account number')}</dt>
                            <dd className={styles.copyValueRow}>
                              <span className="num">{transfer.accountNumber}</span>
                              {!isSandbox && (
                                <Button
                                  size="middle"
                                  className={styles.copyButton}
                                  data-copied={copiedKey === 'account' ? 'true' : undefined}
                                  icon={
                                    copiedKey === 'account' ? (
                                      <CheckOutlined aria-hidden="true" />
                                    ) : (
                                      <CopyOutlined aria-hidden="true" />
                                    )
                                  }
                                  aria-label={tx('Sao chép số tài khoản', 'Copy account number')}
                                  onClick={() =>
                                    void copyValue(
                                      'account',
                                      transfer.accountNumber,
                                      tx('Đã sao chép số tài khoản', 'Account number copied'),
                                    )
                                  }
                                >
                                  {copiedKey === 'account'
                                    ? tx('Đã chép', 'Copied')
                                    : tx('Sao chép', 'Copy')}
                                </Button>
                              )}
                            </dd>
                          </div>
                          {vietQr && (
                            <div>
                              <dt>{tx('Nội dung chuyển khoản', 'Transfer content')}</dt>
                              <dd className="num">
                                <Typography.Text copyable>
                                  {vietQr.transferContent ?? vietQr.code}
                                </Typography.Text>
                              </dd>
                              <dd className={styles.paymentDeadline}>
                                {tx(
                                  `Chuyển khoản trước ${formatDateTime(vietQr.expiresAt)}`,
                                  `Transfer before ${formatDateTime(vietQr.expiresAt)}`,
                                )}
                              </dd>
                            </div>
                          )}
                        </dl>
                      );
                      return vietQr ? (
                        <VietQr
                          key={vietQr.code}
                          payment={vietQr}
                          expired={expired}
                          onPaid={onPaid}
                          bankDetails={bankDetails}
                        />
                      ) : (
                        <div className={styles.transferDetails}>{bankDetails}</div>
                      );
                    })()}
                    <p className={styles.paymentHint}>
                      {isSandbox
                        ? tx(
                            'SanGo sẽ mở đơn sau khi nhận được giao dịch thử nghiệm khớp với lượt đặt.',
                            'SanGo will open the booking after receiving a matching sandbox transaction.',
                          )
                        : automatic
                          ? tx(
                              'Quét mã bằng app ngân hàng và giữ nguyên nội dung chuyển khoản. SanGo sẽ tự mở đơn sau khi nhận được xác nhận.',
                              'Scan the code with your banking app and keep the transfer note unchanged. SanGo will open the booking after confirmation.',
                            )
                          : tx(
                              'Sau khi chuyển khoản, bấm Xác nhận thanh toán để gửi đơn cho chủ sân kiểm tra.',
                              'After transferring, click Confirm payment to submit your booking for the owner to verify.',
                            )}
                    </p>
                  </>
                ) : (
                  <Alert
                    type="info"
                    showIcon
                    title={tx(
                      'Chủ sân chưa cung cấp thông tin chuyển khoản.',
                      'The venue owner has not provided bank transfer details yet.',
                    )}
                    description={tx(
                      'Bạn có thể gửi đơn đặt sân rồi liên hệ chủ sân để thanh toán.',
                      'You can submit your booking now and contact the owner to arrange payment.',
                    )}
                  />
                )}
              </>
            )
          )}
          <div className={styles.actions}>
            <Button
              size="large"
              icon={<ArrowLeftOutlined aria-hidden="true" />}
              disabled={loading}
              onClick={onBack}
            >
              {tx('Quay lại', 'Back')}
            </Button>
            {payment && !automatic && (
              <Button
                type="primary"
                size="large"
                loading={loading}
                disabled={blocked || expired}
                onClick={onConfirm}
              >
                {confirmButtonLabel}
              </Button>
            )}
          </div>
        </Section>
      </div>
    </div>
  );
}
