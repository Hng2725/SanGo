import { BankOutlined, LinkOutlined, ReloadOutlined } from '@ant-design/icons';
import { Alert, App, Button, Flex, Tag, Typography } from 'antd';
import { useCallback, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import {
  useGetBankHubStatusQuery,
  useRefreshBankHubStatusMutation,
  useStartBankHubLinkMutation,
} from '../api/paymentSettingsApi';
import styles from './OwnerPaymentSettings.module.css';

interface BankHubSettingsProps {
  ownerId: string;
  hasPaymentSettings: boolean;
}

export function BankHubSettings({ ownerId, hasPaymentSettings }: BankHubSettingsProps) {
  const { message } = App.useApp();
  const { language, tx } = useLanguage();
  const { currentData: status, isError, refetch } = useGetBankHubStatusQuery(ownerId);
  const [startLink, linkRequest] = useStartBankHubLinkMutation();
  const [refresh, refreshRequest] = useRefreshBankHubStatusMutation();
  const [searchParams, setSearchParams] = useSearchParams();
  const returned = searchParams.get('bankhub');
  const checkedReturn = useRef(false);

  const sync = useCallback(
    async (returnAction?: string) => {
      try {
        const result = await refresh(ownerId).unwrap();
        if (result.linked) {
          void message.success(
            tx(
              'Đã liên kết tài khoản với SePay Bank Hub',
              'Account linked with SePay Bank Hub',
            ),
          );
        } else if (returnAction === 'unlinked' && !result.canUnlink) {
          void message.success(
            tx('Đã ngắt liên kết tài khoản ngân hàng', 'Bank account unlinked'),
          );
        } else {
          void message.info(
            tx(
              'Chưa tìm thấy liên kết khớp với thông tin chuyển khoản đã lưu',
              'No link found matching your saved bank transfer details',
            ),
          );
        }
      } catch (error) {
        void message.error(getErrorMessage(error, language));
      }
    },
    [language, message, ownerId, refresh, tx],
  );

  useEffect(() => {
    if (
      (returned !== 'linked' && returned !== 'unlinked') ||
      !status?.mode ||
      checkedReturn.current
    )
      return;
    checkedReturn.current = true;
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('bankhub');
        return next;
      },
      { replace: true },
    );
    void sync(returned);
  }, [returned, setSearchParams, status?.mode, sync]);

  const open = async (action: 'link' | 'unlink') => {
    try {
      const { url } = await startLink(action).unwrap();
      window.location.assign(url);
    } catch (error) {
      void message.error(getErrorMessage(error, language));
    }
  };

  if (isError) {
    return (
      <Alert
        className={styles.bankHub}
        type="error"
        showIcon
        title={tx(
          'Không tải được trạng thái SePay Bank Hub',
          'Unable to load SePay Bank Hub status',
        )}
        action={
          <Button size="small" onClick={() => void refetch()}>
            {tx('Thử lại', 'Retry')}
          </Button>
        }
      />
    );
  }
  if (!status) return null;

  const busy = linkRequest.isLoading || refreshRequest.isLoading;
  return (
    <div className={styles.bankHub}>
      <Flex gap={8} align="center" wrap>
        <BankOutlined aria-hidden="true" />
        <Typography.Text strong>SePay Bank Hub</Typography.Text>
        <Tag color={status.linked ? 'success' : undefined}>
          {!status.mode
            ? tx('Chưa bật', 'Not enabled')
            : status.linked
              ? tx('Đã liên kết', 'Linked')
              : tx('Chưa liên kết', 'Not linked')}
        </Tag>
        {status.mode === 'sandbox' && <Tag color="warning">Sandbox</Tag>}
      </Flex>
      <Typography.Text type="secondary">
        {!status.mode
          ? tx(
              'SanGo cần cấu hình SePay Bank Hub để bật liên kết ngân hàng.',
              'SanGo requires SePay Bank Hub configuration to enable bank linking.',
            )
          : status.linked
            ? tx(
                'SanGo tự xác nhận đúng giao dịch chuyển khoản cho lượt đặt sân.',
                'SanGo automatically confirms matching bank transfers for bookings.',
              )
            : status.canUnlink
              ? tx(
                  'Tài khoản đang liên kết khác với thông tin nhận tiền đã lưu.',
                  'The linked bank account differs from your saved transfer details.',
                )
              : tx(
                  'Lưu thông tin nhận tiền rồi xác minh đúng tài khoản đó trên trang bảo mật của SePay.',
                  'Save your bank transfer details, then verify that exact account on SePay.',
                )}
      </Typography.Text>
      {status.mode && (
        <Flex gap={8} wrap>
          {!status.canUnlink && (
            <Button
              icon={<LinkOutlined />}
              disabled={!hasPaymentSettings || busy}
              onClick={() => void open('link')}
            >
              {tx('Liên kết ngân hàng', 'Link bank account')}
            </Button>
          )}
          <Button
            icon={<ReloadOutlined />}
            loading={refreshRequest.isLoading}
            disabled={busy}
            onClick={() => void sync()}
          >
            {tx('Kiểm tra liên kết', 'Check link status')}
          </Button>
          {status.canUnlink && (
            <Button danger disabled={busy} onClick={() => void open('unlink')}>
              {tx('Ngắt liên kết', 'Unlink')}
            </Button>
          )}
        </Flex>
      )}
    </div>
  );
}
