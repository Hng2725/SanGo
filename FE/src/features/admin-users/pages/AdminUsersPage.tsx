import { useState } from 'react';
import {
  Alert,
  App,
  Avatar,
  Button,
  Dropdown,
  Grid,
  Input,
  List,
  Pagination,
  Select,
  Skeleton,
  Table,
  Tabs,
  Typography,
  type TableProps,
} from 'antd';
import { MoreOutlined, SearchOutlined } from '@ant-design/icons';
import { useSearchParams } from 'react-router';
import type { AdminUserQuery, UserDto } from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDebounce } from '@/common/hooks/useDebounce';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { getOwnerStatusLabel, getUserStatusLabel } from '@/common/i18n/labels';
import { formatDate } from '@/common/utils/format';
import { ConfirmAction } from '@/components/feedback/ConfirmAction';
import { EmptyState } from '@/components/feedback/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { StatusDot } from '@/components/feedback/StatusDot';
import { UserRoleTag } from '../components/UserRoleTag';
import {
  useApproveOwnerMutation,
  useCountsQuery,
  useSetStatusMutation,
  useUsersQuery,
} from '../api/adminUsersApi';
type ActionKind = 'approve' | 'reject' | 'lock' | 'unlock';
interface ActionState {
  kind: ActionKind;
  user: UserDto;
}
const tabs = ['all', 'customers', 'owners', 'pending', 'locked'] as const;
type Tab = (typeof tabs)[number];
function isTab(value: string | null): value is Tab {
  return tabs.some((tab) => tab === value);
}
function formatPhone(phone: string | null) {
  return phone?.replace(/^(0\d{3})(\d{3})(\d{3})$/, '$1 $2 $3') ?? '–';
}
export default function AdminUsersPage() {
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Người dùng', 'Users'));
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const [params, setParams] = useSearchParams();
  const activeTab: Tab = isTab(params.get('tab')) ? (params.get('tab') as Tab) : 'all';
  const role =
    activeTab === 'customers'
      ? 'CUSTOMER'
      : activeTab === 'owners' || activeTab === 'pending'
        ? 'OWNER'
        : undefined;
  const [search, setSearch] = useState(params.get('q') ?? '');
  const q = useDebounce(search);
  const [action, setAction] = useState<ActionState | null>(null);
  const [note, setNote] = useState('');
  const [actionError, setActionError] = useState('');
  const page = Math.max(1, Number(params.get('page')) || 1);
  const pageSize = [10, 20, 50].includes(Number(params.get('pageSize')))
    ? Number(params.get('pageSize'))
    : 20;
  const sort =
    params.get('sort') === 'oldest' || params.get('sort') === 'name'
      ? (params.get('sort') as 'oldest' | 'name')
      : 'newest';
  const query: AdminUserQuery = {
    page,
    pageSize,
    sort,
    ...(q ? { q } : {}),
    ...(role ? { role } : {}),
    ...(activeTab === 'pending'
      ? { ownerStatus: 'PENDING' as const }
      : activeTab === 'locked'
        ? { status: 'LOCKED' as const }
        : {}),
  };
  const { data, isFetching, error, refetch } = useUsersQuery(query);
  const { data: counts } = useCountsQuery();
  const [setStatus, statusState] = useSetStatusMutation();
  const [approveOwner, approveState] = useApproveOwnerMutation();
  const updateParams = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) =>
      value ? next.set(key, value) : next.delete(key),
    );
    setParams(next);
  };
  const openAction = (kind: ActionKind, user: UserDto) => {
    setAction({ kind, user });
    setNote('');
    setActionError('');
  };
  const submitAction = async () => {
    if (!action) return;
    if (action.kind === 'reject' && note.trim().length < 3) {
      setActionError(
        tx(
          'Vui lòng nêu lý do từ chối, ít nhất 3 ký tự.',
          'Please provide a rejection reason of at least 3 characters.',
        ),
      );
      return;
    }
    try {
      if (action.kind === 'approve' || action.kind === 'reject')
        await approveOwner({
          id: action.user.id,
          body: {
            decision: action.kind === 'approve' ? 'APPROVED' : 'REJECTED',
            ...(action.kind === 'reject' ? { note: note.trim() } : {}),
          },
        }).unwrap();
      else
        await setStatus({
          id: action.user.id,
          body: { status: action.kind === 'lock' ? 'LOCKED' : 'ACTIVE' },
        }).unwrap();
      message.success(
        action.kind === 'approve'
          ? tx('Đã duyệt chủ sân', 'Venue owner approved')
          : action.kind === 'reject'
            ? tx('Đã từ chối chủ sân', 'Venue owner rejected')
            : action.kind === 'lock'
              ? tx('Đã khóa tài khoản', 'Account locked')
              : tx('Đã mở khóa tài khoản', 'Account unlocked'),
      );
      setAction(null);
    } catch (failure) {
      setActionError(getErrorMessage(failure, language));
    }
  };
  const actions = (user: UserDto) =>
    user.role === 'ADMIN'
      ? []
      : [
          {
            key: user.status === 'LOCKED' ? 'unlock' : 'lock',
            label:
              user.status === 'LOCKED'
                ? tx('Mở khóa tài khoản', 'Unlock account')
                : tx('Khóa tài khoản', 'Lock account'),
            onClick: () => openAction(user.status === 'LOCKED' ? 'unlock' : 'lock', user),
          },
          ...(user.role === 'OWNER' && user.ownerStatus === 'PENDING'
            ? [
                {
                  key: 'approve',
                  label: tx('Duyệt chủ sân', 'Approve venue owner'),
                  onClick: () => openAction('approve', user),
                },
                {
                  key: 'reject',
                  label: tx('Từ chối chủ sân', 'Reject venue owner'),
                  onClick: () => openAction('reject', user),
                },
              ]
            : []),
        ];
  const columns: TableProps<UserDto>['columns'] = [
    {
      title: tx('Người dùng', 'User'),
      dataIndex: 'fullName',
      render: (_, user) => (
        <div className="user-cell">
          <Avatar size={34} className={`role-avatar role-avatar-${user.role.toLowerCase()}`}>
            {user.fullName.slice(0, 1)}
          </Avatar>
          <div>
            <strong>{user.fullName}</strong>
            <small>{user.email}</small>
          </div>
        </div>
      ),
    },
    {
      title: tx('Vai trò', 'Role'),
      dataIndex: 'role',
      render: (role: UserDto['role']) => <UserRoleTag role={role} />,
    },
    {
      title: tx('Tài khoản', 'Account'),
      dataIndex: 'status',
      render: (status: UserDto['status']) => (
        <StatusDot
          label={getUserStatusLabel(status, language)}
          tone={status === 'ACTIVE' ? 'success' : 'error'}
        />
      ),
    },
    {
      title: tx('Duyệt chủ sân', 'Owner approval'),
      render: (_, user) =>
        user.role === 'OWNER' ? (
          <StatusDot
            label={getOwnerStatusLabel(user.ownerStatus, language)}
            tone={
              user.ownerStatus === 'PENDING'
                ? 'warning'
                : user.ownerStatus === 'APPROVED'
                  ? 'success'
                  : 'error'
            }
          />
        ) : (
          '–'
        ),
    },
    {
      title: tx('Số điện thoại', 'Phone number'),
      dataIndex: 'phone',
      render: (phone: string | null) => <span className="num">{formatPhone(phone)}</span>,
    },
    {
      title: tx('Ngày tham gia', 'Joined date'),
      dataIndex: 'createdAt',
      render: (value: string) => <span className="num">{formatDate(value)}</span>,
    },
    {
      title: tx('Thao tác', 'Actions'),
      render: (_, user) => (
        <div className="user-actions">
          {user.role === 'OWNER' && user.ownerStatus === 'PENDING' && (
            <>
              <Button size="small" type="primary" onClick={() => openAction('approve', user)}>
                {tx('Duyệt', 'Approve')}
              </Button>
              <Button
                size="small"
                className="user-reject-button"
                onClick={() => openAction('reject', user)}
              >
                {tx('Từ chối', 'Reject')}
              </Button>
            </>
          )}
          {user.role !== 'ADMIN' && (
            <Dropdown trigger={['hover', 'click']} menu={{ items: actions(user) }}>
              <Button
                type="text"
                icon={<MoreOutlined />}
                aria-label={tx('Thao tác khác', 'More actions')}
              />
            </Dropdown>
          )}
        </div>
      ),
    },
  ];
  const count = (tab: Tab) =>
    tab === 'all'
      ? counts?.all
      : tab === 'customers'
        ? counts?.customers
        : tab === 'owners'
          ? counts?.owners
          : tab === 'pending'
            ? counts?.pendingOwners
            : counts?.locked;
  const labels: Record<Tab, string> = {
    all: tx('Tất cả', 'All'),
    customers: tx('Khách đặt sân', 'Customers'),
    owners: tx('Chủ sân', 'Venue owners'),
    pending: tx('Chờ duyệt', 'Pending approval'),
    locked: tx('Đã khóa', 'Locked'),
  };
  return (
    <>
      <PageHeader
        title={tx('Người dùng', 'Users')}
        description={tx(
          'Quản lý tài khoản, duyệt chủ sân mới và khóa tài khoản vi phạm.',
          'Manage accounts, approve new venue owners, and lock violating accounts.',
        )}
      />
      <Tabs
        className="users-tabs"
        activeKey={activeTab}
        onChange={(key) => updateParams({ tab: key, role: undefined, page: undefined })}
        items={tabs.map((tab) => ({
          key: tab,
          label: (
            <span className="users-tab-label">
              {labels[tab]}
              <span className={`users-tab-count ${tab === 'pending' ? 'users-tab-pending' : ''}`}>
                {count(tab) ?? '…'}
              </span>
            </span>
          ),
        }))}
      />
      <div className="users-toolbar">
        <div className="users-filters">
          <Input
            prefix={<SearchOutlined />}
            allowClear
            placeholder={tx('Tìm tên, email, số điện thoại', 'Search by name, email, or phone')}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              updateParams({ q: event.target.value || undefined, page: undefined });
            }}
          />
        </div>
        <div className="users-toolbar-controls">
          <div className="users-sort">
            <span>{tx('Sắp xếp:', 'Sort by:')}</span>
            <Select
              aria-label={tx('Sắp xếp', 'Sort by')}
              value={sort}
              onChange={(value) => updateParams({ sort: value, page: undefined })}
              options={[
                { value: 'newest', label: tx('Mới tham gia', 'Newest') },
                { value: 'oldest', label: tx('Cũ nhất', 'Oldest') },
                { value: 'name', label: tx('Tên A–Z', 'Name A–Z') },
              ]}
            />
          </div>
        </div>
      </div>
      {error ? (
        <Alert
          type="error"
          showIcon
          title={getErrorMessage(error, language)}
          action={<Button onClick={() => refetch()}>{tx('Thử lại', 'Retry')}</Button>}
        />
      ) : !data && isFetching ? (
        <Skeleton active />
      ) : data?.items.length === 0 ? (
        <EmptyState
          description={
            q
              ? tx(`Không có người dùng khớp với “${q}”.`, `No users matching “${q}”.`)
              : activeTab === 'pending'
                ? tx('Chưa có chủ sân nào chờ duyệt.', 'No venue owners pending approval.')
                : activeTab === 'locked'
                  ? tx('Không có tài khoản nào bị khóa.', 'No locked accounts.')
                  : tx('Chưa có người dùng.', 'No users yet.')
          }
          action={
            q && (
              <Button
                onClick={() => {
                  setSearch('');
                  updateParams({ q: undefined });
                }}
              >
                {tx('Xóa tìm kiếm', 'Clear search')}
              </Button>
            )
          }
        />
      ) : screens.lg ? (
        <Table
          rowKey="id"
          size="middle"
          columns={columns}
          dataSource={data?.items ?? []}
          loading={isFetching}
          pagination={false}
          rowClassName={(user) => (user.ownerStatus === 'PENDING' ? 'pending-user-row' : '')}
          className="users-table"
        />
      ) : (
        <List
          loading={isFetching}
          dataSource={data?.items ?? []}
          renderItem={(user) => (
            <List.Item
              className={user.ownerStatus === 'PENDING' ? 'pending-user-row' : ''}
              actions={
                user.role !== 'ADMIN'
                  ? [
                      <Dropdown
                        key="actions"
                        trigger={['hover', 'click']}
                        menu={{ items: actions(user) }}
                      >
                        <Button
                          type="text"
                          icon={<MoreOutlined />}
                          aria-label={tx('Thao tác khác', 'More actions')}
                        />
                      </Dropdown>,
                    ]
                  : undefined
              }
            >
              <List.Item.Meta
                avatar={
                  <Avatar
                    size={34}
                    className={`role-avatar role-avatar-${user.role.toLowerCase()}`}
                  >
                    {user.fullName.slice(0, 1)}
                  </Avatar>
                }
                title={user.fullName}
                description={
                  <>
                    <div>{user.email}</div>
                    <div className="user-mobile-role">
                      <UserRoleTag role={user.role} />
                    </div>
                    <StatusDot
                      label={getUserStatusLabel(user.status, language)}
                      tone={user.status === 'ACTIVE' ? 'success' : 'error'}
                    />
                    {user.role === 'OWNER' && (
                      <StatusDot
                        label={getOwnerStatusLabel(user.ownerStatus, language)}
                        tone={
                          user.ownerStatus === 'PENDING'
                            ? 'warning'
                            : user.ownerStatus === 'APPROVED'
                              ? 'success'
                              : 'error'
                        }
                      />
                    )}
                  </>
                }
              />
            </List.Item>
          )}
        />
      )}
      {data && data.total > 0 && (
        <div className="users-pagination">
          <Typography.Text type="secondary">
            {tx(
              `Hiển thị ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, data.total)} trong ${data.total} người dùng`,
              `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, data.total)} of ${data.total} users`,
            )}
          </Typography.Text>
          <Pagination
            current={page}
            pageSize={pageSize}
            total={data.total}
            simple={!screens.lg}
            showSizeChanger={screens.lg}
            pageSizeOptions={[10, 20, 50]}
            onChange={(nextPage, nextSize) =>
              updateParams({ page: String(nextPage), pageSize: String(nextSize) })
            }
          />
        </div>
      )}
      <ConfirmAction
        open={!!action}
        title={tx(
          `${action?.kind === 'approve' ? 'Duyệt chủ sân' : action?.kind === 'reject' ? 'Từ chối chủ sân' : action?.kind === 'lock' ? 'Khóa tài khoản' : 'Mở khóa tài khoản'} ${action?.user.fullName ?? ''}?`,
          `${action?.kind === 'approve' ? 'Approve venue owner' : action?.kind === 'reject' ? 'Reject venue owner' : action?.kind === 'lock' ? 'Lock account' : 'Unlock account'} ${action?.user.fullName ?? ''}?`,
        )}
        confirmText={
          action?.kind === 'approve'
            ? tx('Duyệt chủ sân', 'Approve venue owner')
            : action?.kind === 'reject'
              ? tx('Từ chối', 'Reject')
              : action?.kind === 'lock'
                ? tx('Khóa tài khoản', 'Lock account')
                : tx('Mở khóa', 'Unlock')
        }
        danger={action?.kind === 'reject' || action?.kind === 'lock'}
        loading={statusState.isLoading || approveState.isLoading}
        onCancel={() => setAction(null)}
        onConfirm={submitAction}
      >
        <p>{action?.user.email}</p>
        {action?.kind === 'reject' && (
          <Input.TextArea
            aria-label={tx('Lý do từ chối', 'Rejection reason')}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            maxLength={300}
            showCount
            placeholder={tx('Lý do từ chối', 'Rejection reason')}
          />
        )}
        {actionError && <Alert type="error" title={actionError} />}
      </ConfirmAction>
    </>
  );
}
