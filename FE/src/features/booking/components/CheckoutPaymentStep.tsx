import { ArrowLeftOutlined } from '@ant-design/icons';
import { Alert, Button, QRCode, Skeleton, Typography } from 'antd';
import { useEffect, useRef, type ReactNode } from 'react';
import type { CheckoutPaymentDto, VietQrPaymentDto } from '@sango/shared';
import { formatCurrency, formatDateTime } from '@/common/utils/format';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import styles from '../pages/CheckoutPage.module.css';
import { useGetPaymentStatusQuery } from '../api/paymentApi';
import { PaymentStatusBadge } from './PaymentStatusBadge';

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

function VietQr({ payment, expired, onPaid }: {
  payment: VietQrPaymentDto;
  expired: boolean;
  onPaid: (bookingId: string) => void;
}) {
  const { currentData } = useGetPaymentStatusQuery(payment.code, {
    pollingInterval: 5000, skipPollingIfUnfocused: true,
  });
  const status = currentData?.status ?? payment.status;
  const canScan = !expired && (status === 'PENDING' || status === 'MANUAL');
  const navigated = useRef(false);

  useEffect(() => {
    if (!payment.automatic || currentData?.status !== 'PAID' || !currentData.bookingId || navigated.current) return;
    navigated.current = true;
    onPaid(currentData.bookingId);
  }, [currentData, onPaid, payment.automatic]);

  return (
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
          aria-label="Mã VietQR chuyển khoản"
        />
      )}
      <figcaption aria-live="polite">
        <PaymentStatusBadge status={status} />
        {payment.automatic && status === 'PAID' && !currentData?.bookingId && (
          <span className={styles.paymentResolution}>Đang hoàn tất đơn đặt sân.</span>
        )}
        {(status === 'REVIEW' || status === 'EXPIRED') && (
          <span className={styles.paymentResolution}>Nếu đã chuyển tiền, liên hệ chủ sân để đối soát.</span>
        )}
      </figcaption>
    </figure>
  );
}

export function CheckoutPaymentStep({
  venueName,
  courtName,
  expiryNotice,
  summary,
  sendWithoutTransferLabel = 'Gửi đơn đặt sân',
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
  const transfer = payment?.transfer;
  const vietQr = payment?.vietQr;
  const automatic = Boolean(vietQr?.automatic);

  return (
    <div className={`${styles.page} ${styles.paymentPage}`} ref={revealPaymentStep}>
      <PageHeader title="Thanh toán chuyển khoản" description={`${venueName} · ${courtName}`} />
      <div className={styles.sections}>
        {expiryNotice}
        <Section title="Thông tin chuyển khoản">
          {error && (
            <Alert
              type="error"
              showIcon
              title={error}
              action={
                onRetry && (
                  <Button size="small" onClick={onRetry}>
                    Thử lại
                  </Button>
                )
              }
            />
          )}
          {expired && !automatic ? (
            <p className={styles.paymentHint}>
              Nếu đã chuyển khoản, hãy liên hệ chủ sân trước khi đặt lại.
            </p>
          ) : !payment && !error ? (
            <Skeleton active paragraph={{ rows: 3 }} />
          ) : (
            payment && (
              <>
                {summary}
                <div className={styles.paymentTotal}>
                  <span>{transfer ? 'Số tiền cần chuyển' : 'Tổng tiền đặt sân'}</span>
                  <strong className="num">{formatCurrency(payment.totalPrice)}</strong>
                </div>
                {transfer ? (
                  <>
                    {vietQr?.sandbox && (
                      <Alert type="warning" showIcon title="Thanh toán thử nghiệm SePay"
                        description="Chỉ dùng giao dịch mô phỏng trên Sandbox. Không chuyển tiền vào tài khoản này."
                      />
                    )}
                    <div className={styles.transferDetails}>
                      <dl className={styles.bankDetails}>
                        <div>
                          <dt>Tên ngân hàng</dt>
                          <dd>{transfer.bankName}</dd>
                        </div>
                        <div>
                          <dt>Số tài khoản</dt>
                          <dd className="num">{transfer.accountNumber}</dd>
                        </div>
                        {vietQr && (
                          <div>
                            <dt>Nội dung chuyển khoản</dt>
                            <dd className="num">
                              <Typography.Text copyable>
                                {vietQr.transferContent ?? vietQr.code}
                              </Typography.Text>
                            </dd>
                            <dd className={styles.paymentDeadline}>Chuyển khoản trước {formatDateTime(vietQr.expiresAt)}</dd>
                          </div>
                        )}
                      </dl>
                      {vietQr && <VietQr key={vietQr.code} payment={vietQr} expired={expired} onPaid={onPaid} />}
                    </div>
                    <p className={styles.paymentHint}>
                      {vietQr?.sandbox
                        ? 'SanGo sẽ mở đơn sau khi nhận được giao dịch thử nghiệm khớp với lượt đặt.'
                        : automatic
                        ? 'Quét mã bằng app ngân hàng và giữ nguyên nội dung chuyển khoản. SanGo sẽ tự mở đơn sau khi nhận được xác nhận.'
                        : 'Gửi đơn rồi liên hệ chủ sân để thanh toán và đối soát.'}
                    </p>
                  </>
                ) : (
                  <Alert
                    type="info"
                    showIcon
                    title="Chủ sân chưa cung cấp thông tin chuyển khoản."
                    description="Bạn có thể gửi đơn đặt sân rồi liên hệ chủ sân để thanh toán."
                  />
                )}
              </>
            )
          )}
          <div className={styles.actions}>
            <Button
              icon={<ArrowLeftOutlined aria-hidden="true" />}
              disabled={loading}
              onClick={onBack}
            >
              Quay lại
            </Button>
            {payment && !automatic && (
              <Button
                type="primary"
                loading={loading}
                disabled={blocked || expired}
                onClick={onConfirm}
              >
                {sendWithoutTransferLabel}
              </Button>
            )}
          </div>
        </Section>
      </div>
    </div>
  );
}
