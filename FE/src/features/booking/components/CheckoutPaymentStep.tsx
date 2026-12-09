import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeftOutlined, CheckOutlined, CopyOutlined } from '@ant-design/icons';
import { Alert, App, Button, Skeleton, Steps } from 'antd';
import type { CheckoutPaymentDto } from '@sango/shared';
import {
  useLanguage,
  type Language,
  type LanguageValue,
} from '@/common/contexts/LanguageContext';
import { formatCurrency } from '@/common/utils/format';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import styles from '../pages/CheckoutPage.module.css';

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
}

function revealPaymentStep(element: HTMLDivElement | null) {
  element?.scrollIntoView?.({ block: 'start' });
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
}: CheckoutPaymentStepProps) {
  const { tx } = useOptionalLanguage();
  const { message } = App.useApp();
  const [copiedKey, setCopiedKey] = useState<'account' | 'amount' | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transfer = payment?.transfer;
  const submitWithoutTransferLabel =
    sendWithoutTransferLabel ?? tx('Gửi đơn đặt sân', 'Submit booking');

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
          {expired ? (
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
                    {transfer && (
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
                    <div className={styles.transferDetails}>
                      <dl className={styles.bankDetails}>
                        <div>
                          <dt>{tx('Tên ngân hàng', 'Bank name')}</dt>
                          <dd>{transfer.bankName}</dd>
                        </div>
                        <div>
                          <dt>{tx('Số tài khoản', 'Account number')}</dt>
                          <dd className={styles.copyValueRow}>
                            <span className="num">{transfer.accountNumber}</span>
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
                          </dd>
                        </div>
                      </dl>
                      {transfer.qrImageDataUrl && (
                        <figure className={styles.paymentQr}>
                          <img
                            src={transfer.qrImageDataUrl}
                            alt={tx('Mã QR chuyển khoản', 'Bank transfer QR code')}
                            width={180}
                            height={180}
                          />
                          <figcaption>{tx('Mã QR của chủ sân', "Owner's QR code")}</figcaption>
                        </figure>
                      )}
                    </div>
                    <p className={styles.paymentHint}>
                      {tx(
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
            {payment && (
              <Button
                type="primary"
                size="large"
                loading={loading}
                disabled={blocked || expired}
                onClick={onConfirm}
              >
                {transfer
                  ? tx('Xác nhận thanh toán', 'Confirm payment')
                  : submitWithoutTransferLabel}
              </Button>
            )}
          </div>
        </Section>
      </div>
    </div>
  );
}
