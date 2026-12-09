import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Alert, Button } from 'antd';
import {
  CalendarOutlined,
  CheckCircleOutlined,
  ReloadOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import { SPORTS, toVnParts, type SearchVenuesQuery } from '@sango/shared';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useGetLocationsQuery } from '@/features/owner-venues';
import {
  QuickSearchForm,
  SportShortcuts,
  VenueCard,
  VenueCardSkeleton,
  useGetVenuesQuery,
} from '@/features/search';
import styles from './HomePage.module.css';

export default function HomePage() {
  const { tx } = useLanguage();
  useDocumentTitle(tx('Trang chủ', 'Home'));
  const navigate = useNavigate();
  const [date, setDate] = useState(() => toVnParts(new Date()).dateStr);
  const locations = useGetLocationsQuery();
  const featured = useGetVenuesQuery({ sort: 'rating', pageSize: 6 });

  const search = (filters: Partial<SearchVenuesQuery>) => {
    const params = new URLSearchParams();
    if (filters.sport) params.set('sport', filters.sport);
    if (filters.city) params.set('city', filters.city);
    if (filters.date) params.set('date', filters.date);
    navigate(`/venues${params.size ? `?${params}` : ''}`, { viewTransition: true });
  };

  return (
    <div className={styles.page}>
      <section className={styles.hero} aria-labelledby="home-title">
        <div className={styles.intro}>
          <div className={styles.copy}>
            <h1 id="home-title">
              {tx('Tìm sân trống,', 'Find open courts,')} <br />
              {tx('đặt giờ chơi.', 'book your game.')}
            </h1>
            <p>
              {tx(
                'Chọn môn thể thao, khu vực và ngày chơi. Xem lịch trống rồi chọn khung giờ phù hợp với bạn.',
                'Choose a sport, area, and date. Check live availability and book the time slots that suit you.',
              )}
            </p>
          </div>
          <div className={styles.summary} aria-label={tx('Khám phá sân trên SanGo', 'Explore venues on SanGo')}>
            <div>
              {featured.isLoading ? (
                <span className={styles.summaryPending} aria-busy="true" aria-label={tx('Đang tải số cụm sân', 'Loading venue count')} />
              ) : (
                <strong>{featured.isError ? '—' : (featured.data?.total ?? 0)}</strong>
              )}
              <span>{tx('Cụm sân', 'Venues')}</span>
            </div>
            <div>
              <strong>{SPORTS.length}</strong>
              <span>{tx('Môn thể thao', 'Sports')}</span>
            </div>
          </div>
        </div>
        <QuickSearchForm
          date={date}
          onDateChange={setDate}
          locations={locations.data ?? []}
          locationsLoading={locations.isLoading}
          onSearch={search}
        />
        {locations.isError && (
          <Alert
            type="warning"
            showIcon
            title={tx(
              'Chưa tải được khu vực. Bạn vẫn có thể tìm theo môn và ngày.',
              'Could not load locations. You can still search by sport and date.',
            )}
            action={
              <Button onClick={() => void locations.refetch()}>
                {tx('Tải lại khu vực', 'Reload areas')}
              </Button>
            }
          />
        )}
        <div className={styles.benefits}>
          <span>
            <CalendarOutlined aria-hidden="true" />
            {tx('Lịch trống theo giờ', 'Hourly availability')}
          </span>
          <span>
            <WalletOutlined aria-hidden="true" />
            {tx('Giá thuê rõ ràng', 'Transparent hourly rates')}
          </span>
          <span>
            <CheckCircleOutlined aria-hidden="true" />
            {tx('Chọn nhiều khung liên tiếp', 'Book consecutive slots')}
          </span>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="home-sports-title">
        <div className={styles.sectionHeading}>
          <div>
            <h2 id="home-sports-title">{tx('Tìm theo môn thể thao', 'Browse by sport')}</h2>
            <p>
              {tx(
                'Chọn môn bạn muốn chơi để khám phá các sân phù hợp.',
                'Pick your sport to discover nearby courts.',
              )}
            </p>
          </div>
        </div>
        <SportShortcuts />
      </section>

      <section className={styles.section} aria-labelledby="home-featured-title">
        <div className={styles.sectionHeading}>
          <div>
            <h2 id="home-featured-title">{tx('Sân nổi bật', 'Featured venues')}</h2>
            <p>
              {tx(
                'Khám phá những cụm sân được đánh giá cao trên SanGo.',
                'Discover top-rated sports venues on SanGo.',
              )}
            </p>
          </div>
          <Link to="/venues?sort=rating" viewTransition>
            {tx('Xem tất cả', 'View all')}
          </Link>
        </div>
        {featured.isLoading ? (
          <div className={styles.venueGrid} role="status" aria-label={tx('Đang tải sân nổi bật', 'Loading featured venues')}>
            {Array.from({ length: 6 }, (_, index) => (
              <VenueCardSkeleton key={index} />
            ))}
          </div>
        ) : featured.isError ? (
          <Alert
            type="error"
            showIcon
            title={tx('Chưa tải được sân nổi bật', 'Could not load featured venues')}
            description={tx('Kiểm tra kết nối và thử lại.', 'Check your connection and try again.')}
            action={
              <Button
                icon={<ReloadOutlined aria-hidden="true" />}
                onClick={() => void featured.refetch()}
                loading={featured.isFetching}
              >
                {tx('Thử lại', 'Try again')}
              </Button>
            }
          />
        ) : !featured.data?.items.length ? (
          <div className={styles.empty}>
            <EmptyState
              description={tx('Chưa có cụm sân nổi bật nào.', 'No featured venues available yet.')}
              action={
                <Button
                  type="primary"
                  onClick={() => navigate('/venues', { viewTransition: true })}
                >
                  {tx('Tìm các sân khác', 'Browse all venues')}
                </Button>
              }
            />
          </div>
        ) : (
          <div className={styles.venueGrid}>
            {featured.data.items.map((venue) => (
              <VenueCard key={venue.id} venue={venue} date={date} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
