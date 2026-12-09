import { useRef } from 'react';
import { Alert, Button, Pagination, Select, Tabs } from 'antd';
import { AppstoreOutlined, CompassOutlined } from '@ant-design/icons';
import { SPORTS, type SearchVenuesQuery } from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { FilterField } from '@/components/forms/FilterField';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { useDebounce } from '@/common/hooks/useDebounce';
import { useMediaQuery } from '@/common/hooks/useMediaQuery';
import { useGetLocationsQuery } from '@/features/owner-venues';
import { useGetVenuesQuery } from '../api/searchApi';
import { useUrlFilters } from '../hooks/useUrlFilters';
import { SearchFilters, type SearchFilterValues } from '../components/SearchFilters';
import { SearchResults } from '../components/SearchResults';
import styles from './SearchPage.module.css';

const FILTER_DEFAULTS: SearchFilterValues = {
  q: undefined,
  sport: undefined,
  city: undefined,
  district: undefined,
  date: undefined,
  from: undefined,
  to: undefined,
  sort: 'rating',
  page: '1',
  pageSize: '12',
};

export default function SearchPage() {
  const { tx } = useLanguage();
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const resultsRef = useRef<HTMLElement | null>(null);
  useDocumentTitle(tx('Tìm sân thể thao', 'Find sports venues'));
  const [filters, setFilters, resetFilters] = useUrlFilters(FILTER_DEFAULTS);
  const keyword = useDebounce(filters.q?.trim() || undefined, 400);
  const locations = useGetLocationsQuery();
  const sort: SearchVenuesQuery['sort'] =
    filters.sort === 'newest' || filters.sort === 'name' ? filters.sort : 'rating';
  const query: Partial<SearchVenuesQuery> = {
    q: keyword,
    sport: SPORTS.find((sport) => sport === filters.sport),
    city: filters.city,
    district: filters.district,
    date: filters.date,
    from: filters.date ? filters.from : undefined,
    to: filters.date ? filters.to : undefined,
    sort,
    page: Number(filters.page) || 1,
    pageSize: Number(filters.pageSize) || 12,
  };
  const venues = useGetVenuesQuery(query);
  const initialLoading = venues.isLoading && !venues.data;
  const updating = venues.isFetching && Boolean(venues.data);
  const renderResults = (view: 'list' | 'map') => (
    <SearchResults
      venues={venues.data?.items ?? []}
      date={filters.date}
      loading={initialLoading}
      updating={updating}
      error={venues.isError}
      view={view}
      onRetry={() => void venues.refetch()}
      onReset={resetFilters}
    />
  );

  return (
    <div className={styles.page}>
      <PageHeader
        title={tx('Tìm sân thể thao', 'Find sports venues')}
        description={tx(
          'Chọn môn, khu vực và thời gian để tìm sân phù hợp với bạn.',
          'Choose a sport, area, and time to find the right venue for you.',
        )}
      />
      <SearchFilters
        filters={filters}
        locations={locations.data ?? []}
        locationsLoading={locations.isLoading}
        onChange={setFilters}
        onReset={resetFilters}
      />
      {locations.isError && (
        <Alert
          type="warning"
          showIcon
          title={tx(
            'Chưa tải được khu vực. Bạn vẫn có thể tìm theo tên sân và môn thể thao.',
            'Could not load areas. You can still search by venue name and sport.',
          )}
          action={
            <Button onClick={() => void locations.refetch()}>
              {tx('Tải lại khu vực', 'Reload areas')}
            </Button>
          }
        />
      )}
      <section ref={resultsRef} className={styles.results} aria-labelledby="search-results-title">
        <div className={styles.toolbar}>
          <div>
            <h2 id="search-results-title">{tx('Kết quả tìm kiếm', 'Search results')}</h2>
            <p aria-live="polite">
              {venues.isError
                ? tx('Chưa tải được kết quả.', 'Could not load results.')
                : venues.isFetching
                  ? tx('Đang cập nhật danh sách sân…', 'Updating venues…')
                  : venues.data
                    ? tx(
                        `Tìm thấy ${venues.data.total} cụm sân`,
                        venues.data.total === 1
                          ? 'Found 1 venue'
                          : `Found ${venues.data.total} venues`,
                      )
                    : tx('Đang tìm sân…', 'Searching for venues…')}
            </p>
          </div>
          <FilterField className={styles.sort} htmlFor="search-sort" label={tx('Sắp xếp', 'Sort by')}>
            <Select
              id="search-sort"
              value={sort}
              size="large"
              onChange={(sort) => setFilters({ sort })}
              options={[
                { value: 'rating', label: tx('Đánh giá cao nhất', 'Highest rated') },
                { value: 'newest', label: tx('Mới nhất', 'Newest') },
                { value: 'name', label: tx('Tên từ A đến Z', 'Name A to Z') },
              ]}
            />
          </FilterField>
        </div>
        <Tabs
          className={styles.tabs}
          defaultActiveKey="list"
          items={[
            {
              key: 'list',
              label: tx('Danh sách', 'List'),
              icon: <AppstoreOutlined aria-hidden="true" />,
              children: renderResults('list'),
            },
            {
              key: 'map',
              label: tx('Bản đồ', 'Map'),
              icon: <CompassOutlined aria-hidden="true" />,
              children: renderResults('map'),
            },
          ]}
        />
        {!venues.isError && venues.data && venues.data.total > venues.data.pageSize && (
          <div className={styles.pagination}>
            <Pagination
              current={venues.data.page}
              pageSize={venues.data.pageSize}
              total={venues.data.total}
              showSizeChanger={false}
              onChange={(page) => {
                setFilters({ page: String(page) });
                resultsRef.current?.scrollIntoView?.({
                  behavior: reducedMotion ? 'auto' : 'smooth',
                  block: 'start',
                });
              }}
            />
          </div>
        )}
      </section>
    </div>
  );
}
