import { useState } from 'react';
import { Alert, Button, Empty, Pagination, Skeleton, Table, Tag, Typography, type TableProps } from 'antd';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage, type Language } from '@/common/contexts/LanguageContext';
import { useMediaQuery } from '@/common/hooks/useMediaQuery';
import { formatDateTime } from '@/common/utils/format';
import { Section } from '@/components/layout/Section';
import { useGetAuditLogsQuery, type AuditLogItemDto } from '../api/adminDashboardApi';
import styles from './RecentAuditLogsSection.module.css';

const ACTION_LABELS: Record<string, { vi: string; en: string; color: string }> = {
  USER_STATUS_UPDATED: {
    vi: 'Cập nhật trạng thái người dùng',
    en: 'User status updated',
    color: 'blue',
  },
  OWNER_APPROVAL_UPDATED: {
    vi: 'Xét duyệt chủ sân',
    en: 'Owner approval updated',
    color: 'purple',
  },
  VENUE_HIDDEN: {
    vi: 'Ẩn cụm sân',
    en: 'Venue hidden',
    color: 'orange',
  },
  VENUE_REOPENED: {
    vi: 'Mở lại cụm sân',
    en: 'Venue reopened',
    color: 'green',
  },
};

const TARGET_TYPE_LABELS: Record<string, { vi: string; en: string }> = {
  USER: { vi: 'Người dùng', en: 'User' },
  VENUE: { vi: 'Cụm sân', en: 'Venue' },
};

function getActionMeta(action: string, language: Language): { label: string; color?: string } {
  const entry = ACTION_LABELS[action];
  if (!entry) return { label: action };
  return { label: language === 'en' ? entry.en : entry.vi, color: entry.color };
}

function getTargetTypeLabel(targetType: string, language: Language): string {
  const entry = TARGET_TYPE_LABELS[targetType];
  if (!entry) return targetType;
  return language === 'en' ? entry.en : entry.vi;
}

export function RecentAuditLogsSection() {
  const { language, tx } = useLanguage();
  const mobile = useMediaQuery('(max-width: 767px)');
  const [page, setPage] = useState(1);
  const result = useGetAuditLogsQuery({ page, pageSize: 10 });
  const data = result.data;

  const columns: TableProps<AuditLogItemDto>['columns'] = [
    {
      title: tx('Hành động', 'Action'),
      dataIndex: 'action',
      width: 210,
      render: (value: string) => {
        const meta = getActionMeta(value, language);
        return <Tag color={meta.color}>{meta.label}</Tag>;
      },
    },
    {
      title: tx('Người thực hiện', 'Actor'),
      key: 'actor',
      width: 210,
      render: (_, item) => (
        <div className={styles.actorCell}>
          <strong>{item.actor?.fullName ?? item.actorId}</strong>
          {item.actor?.email && <small>{item.actor.email}</small>}
        </div>
      ),
    },
    {
      title: tx('Đối tượng', 'Target'),
      key: 'target',
      width: 190,
      render: (_, item) => (
        <div className={styles.targetCell}>
          <span>{getTargetTypeLabel(item.targetType, language)}</span>
          <span className={styles.targetId}>{item.targetId}</span>
        </div>
      ),
    },
    {
      title: tx('Lý do', 'Reason'),
      dataIndex: 'reason',
      width: 220,
      render: (value: string | null) => (
        <span className={styles.reason}>{value?.trim() ? value : '—'}</span>
      ),
    },
    {
      title: tx('Thời gian', 'Timestamp'),
      dataIndex: 'createdAt',
      width: 150,
      align: 'right',
      render: (value: string) => (
        <time className={styles.timeCell} dateTime={value}>
          {formatDateTime(value)}
        </time>
      ),
    },
  ];

  return (
    <Section
      title={tx('Nhật ký quản trị gần đây', 'Recent audit logs')}
      extra={
        data ? (
          <span className="section-meta">
            {tx(`${data.total} bản ghi`, `${data.total} entries`)}
          </span>
        ) : undefined
      }
      className={styles.section}
    >
      {result.isLoading ? (
        <Skeleton active paragraph={{ rows: 4 }} />
      ) : result.isError ? (
        <Alert
          type="error"
          showIcon
          title={getErrorMessage(result.error, language)}
          action={
            <Button size="small" onClick={() => void result.refetch()}>
              {tx('Thử lại', 'Retry')}
            </Button>
          }
        />
      ) : !data || data.items.length === 0 ? (
        <Empty description={tx('Chưa có nhật ký quản trị nào.', 'No audit logs yet.')} />
      ) : (
        <>
          {mobile ? (
            <ul
              className={styles.mobileList}
              aria-label={tx('Nhật ký quản trị gần đây', 'Recent audit logs')}
            >
              {data.items.map((item) => {
                const actionMeta = getActionMeta(item.action, language);
                return (
                  <li key={item.id} className={styles.mobileItem}>
                    <div className={styles.mobileHeader}>
                      <Tag color={actionMeta.color}>{actionMeta.label}</Tag>
                      <time className={styles.timeCell} dateTime={item.createdAt}>
                        {formatDateTime(item.createdAt)}
                      </time>
                    </div>
                    <div className={styles.mobileMeta}>
                      <span>
                        {tx('Người thực hiện:', 'Actor:')}{' '}
                        <strong>{item.actor?.fullName ?? item.actorId}</strong>
                        {item.actor?.email ? ` (${item.actor.email})` : ''}
                      </span>
                      <span>
                        {tx('Đối tượng:', 'Target:')}{' '}
                        <strong>{getTargetTypeLabel(item.targetType, language)}</strong> ·{' '}
                        <span className={styles.targetId}>{item.targetId}</span>
                      </span>
                      {item.reason?.trim() && (
                        <Typography.Text className={styles.reason}>
                          {tx('Lý do:', 'Reason:')} {item.reason}
                        </Typography.Text>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Table<AuditLogItemDto>
              rowKey="id"
              size="middle"
              loading={result.isFetching}
              pagination={false}
              dataSource={data.items}
              columns={columns}
              scroll={{ x: 860 }}
            />
          )}
          {data.total > data.pageSize && (
            <div className={styles.pagination}>
              <Pagination
                current={data.page}
                pageSize={data.pageSize}
                total={data.total}
                showSizeChanger={false}
                simple={mobile}
                onChange={(nextPage) => setPage(nextPage)}
              />
            </div>
          )}
        </>
      )}
    </Section>
  );
}