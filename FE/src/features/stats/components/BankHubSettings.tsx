import { BankOutlined, LinkOutlined, ReloadOutlined } from '@ant-design/icons';
import { Alert, App, Button, Flex, Tag, Typography } from 'antd';
import { useCallback, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { getErrorMessage } from '@/common/api/errors';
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
        if (result.linked) void message.success('Đã liên kết tài khoản với SePay Bank Hub');
        else if (returnAction === 'unlinked' && !result.canUnlink) {
          void message.success('Đã ngắt liên kết tài khoản ngân hàng');
        } else {
          void message.info('Chưa tìm thấy liên kết khớp với thông tin chuyển khoản đã lưu');
        }
      } catch (error) {
        void message.error(getErrorMessage(error));
      }
    },
    [message, ownerId, refresh],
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
      void message.error(getErrorMessage(error));
    }
  };

  if (isError) {
    return (
      <Alert
        className={styles.bankHub}
        type="error"
        showIcon
        title="Không tải được trạng thái SePay Bank Hub"
        action={
          <Button size="small" onClick={() => void refetch()}>
            Thử lại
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
          {!status.mode ? 'Chưa bật' : status.linked ? 'Đã liên kết' : 'Chưa liên kết'}
        </Tag>
        {status.mode === 'sandbox' && <Tag color="warning">Sandbox</Tag>}
      </Flex>
      <Typography.Text type="secondary">
        {!status.mode
          ? 'SanGo cần cấu hình SePay Bank Hub để bật liên kết ngân hàng.'
          : status.linked
            ? 'SanGo tự xác nhận đúng giao dịch chuyển khoản cho lượt đặt sân.'
            : status.canUnlink
              ? 'Tài khoản đang liên kết khác với thông tin nhận tiền đã lưu.'
              : 'Lưu thông tin nhận tiền rồi xác minh đúng tài khoản đó trên trang bảo mật của SePay.'}
      </Typography.Text>
      {status.mode && (
        <Flex gap={8} wrap>
          {!status.canUnlink && (
            <Button
              icon={<LinkOutlined />}
              disabled={!hasPaymentSettings || busy}
              onClick={() => void open('link')}
            >
              Liên kết ngân hàng
            </Button>
          )}
          <Button
            icon={<ReloadOutlined />}
            loading={refreshRequest.isLoading}
            disabled={busy}
            onClick={() => void sync()}
          >
            Kiểm tra liên kết
          </Button>
          {status.canUnlink && (
            <Button danger disabled={busy} onClick={() => void open('unlink')}>
              Ngắt liên kết
            </Button>
          )}
        </Flex>
      )}
    </div>
  );
}
