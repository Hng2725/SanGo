import { ArrowLeftOutlined } from '@ant-design/icons';
import { Alert, Button, Skeleton } from 'antd';
import type { ReactNode } from 'react';
import type { CheckoutPaymentDto } from '@sango/shared';
import { formatCurrency } from '@/common/utils/format';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import styles from '../pages/CheckoutPage.module.css';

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
}

function revealPaymentStep(element: HTMLDivElement | null) {
  element?.scrollIntoView?.({ block: 'start' });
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
}: CheckoutPaymentStepProps) {
  const transfer = payment?.transfer;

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
          {expired ? (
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
                      </dl>
                      {transfer.qrImageDataUrl && (
                        <figure className={styles.paymentQr}>
                          <img
                            src={transfer.qrImageDataUrl}
                            alt="Mã QR chuyển khoản"
                            width={180}
                            height={180}
                          />
                          <figcaption>Mã QR của chủ sân</figcaption>
                        </figure>
                      )}
                    </div>
                    <p className={styles.paymentHint}>
                      Sau khi chuyển khoản, bấm Xác nhận thanh toán để gửi đơn cho chủ sân kiểm tra.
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
            {payment && (
              <Button
                type="primary"
                loading={loading}
                disabled={blocked || expired}
                onClick={onConfirm}
              >
                {transfer ? 'Xác nhận thanh toán' : sendWithoutTransferLabel}
              </Button>
            )}
          </div>
        </Section>
      </div>
    </div>
  );
}
