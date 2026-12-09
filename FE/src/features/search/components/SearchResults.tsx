import { Alert, Button, Skeleton, Spin } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import type { VenueCardDto } from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { EmptyState } from '@/components/feedback/EmptyState';
import { VenuesMap } from '@/features/map';
import { VenueCard } from './VenueCard';
import { VenueCardSkeleton } from './VenueCardSkeleton';
import styles from './SearchResults.module.css';

interface SearchResultsProps {
  venues: VenueCardDto[];
  date?: string;
  loading: boolean;
  updating?: boolean;
  error: boolean;
  view?: 'list' | 'map';
  onRetry: () => void;
  onReset: () => void;
}

export function SearchResults({
  venues,
  date,
  loading,
  updating = false,
  error,
  view = 'list',
  onRetry,
  onReset,
}: SearchResultsProps) {
  const { tx } = useLanguage();

  if (loading) {
    if (view === 'map') {
      return (
        <div
          className={styles.map}
          role="status"
          aria-label={tx('Đang tải bản đồ sân', 'Loading venues map')}
        >
          <Skeleton active title={{ width: '35%' }} paragraph={{ rows: 1, width: '50%' }} />
          <Skeleton.Node active className={styles.mapSkeleton} />
        </div>
      );
    }
    return (
      <div
        className={styles.grid}
        role="status"
        aria-label={tx('Đang tìm sân', 'Searching for venues')}
      >
        {Array.from({ length: 6 }, (_, index) => (
          <VenueCardSkeleton key={index} />
        ))}
      </div>
    );
  }

  if (error)
    return (
      <Alert
        type="error"
        showIcon
        title={tx('Chưa tải được danh sách sân', 'Could not load venues')}
        description={tx('Kiểm tra kết nối và thử lại.', 'Check your connection and try again.')}
        action={
          <Button icon={<ReloadOutlined aria-hidden="true" />} onClick={onRetry}>
            {tx('Thử lại', 'Retry')}
          </Button>
        }
      />
    );

  if (!venues.length)
    return (
      <div className={styles.empty}>
        <EmptyState
          description={tx(
            'Không tìm thấy cụm sân nào khớp với bộ lọc hiện tại.',
            'No venues match the current filters.',
          )}
          action={
            <Button type="primary" onClick={onReset}>
              {tx('Xóa bộ lọc', 'Clear filters')}
            </Button>
          }
        />
      </div>
    );

  if (
    view === 'map' &&
    !venues.some((venue) => venue.latitude !== null && venue.longitude !== null)
  )
    return (
      <div className={styles.empty}>
        <EmptyState
          description={tx(
            'Các sân này chưa có vị trí trên bản đồ. Bạn có thể xem thông tin ở chế độ Danh sách.',
            'These venues do not have map coordinates yet. You can view them in List view.',
          )}
        />
      </div>
    );

  if (view === 'map')
    return (
      <Spin spinning={updating}>
        <div className={styles.map} aria-busy={updating || undefined}>
          <p>
            {tx(
              'Vị trí các cụm sân trong trang kết quả này.',
              'Locations of venues on this result page.',
            )}
          </p>
          <VenuesMap venues={venues} />
        </div>
      </Spin>
    );

  return (
    <Spin spinning={updating}>
      <div className={styles.grid} aria-busy={updating || undefined}>
        {venues.map((venue) => (
          <VenueCard key={venue.id} venue={venue} date={date} />
        ))}
      </div>
    </Spin>
  );
}
