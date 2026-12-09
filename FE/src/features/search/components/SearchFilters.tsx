import { Button, Input, Select } from 'antd';
import {
  AppstoreOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  CloseOutlined,
  EnvironmentOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { SPORTS, toVnParts, type LocationDto, type Sport } from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { getSportLabel } from '@/common/i18n/labels';
import { formatDate } from '@/common/utils/format';
import { FilterField } from '@/components/forms/FilterField';
import { SportIcon } from '@/components/icons/SportIcon';
import styles from './SearchFilters.module.css';

export type SearchFilterValues = {
  q: string | undefined;
  sport: string | undefined;
  city: string | undefined;
  district: string | undefined;
  date: string | undefined;
  from: string | undefined;
  to: string | undefined;
  sort: string | undefined;
  page: string | undefined;
  pageSize: string | undefined;
};

interface SearchFiltersProps {
  filters: SearchFilterValues;
  locations: LocationDto[];
  locationsLoading?: boolean;
  onChange: (patch: Partial<SearchFilterValues>) => void;
  onReset: () => void;
}

interface ActiveFilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

// Server timeStrSchema accepts 00:00..23:00 and requires from < to
const FROM_HOURS = Array.from({ length: 23 }, (_, hour) => {
  const value = `${String(hour).padStart(2, '0')}:00`;
  return { value, label: value };
});

const TO_HOURS = Array.from({ length: 23 }, (_, index) => {
  const hour = index + 1;
  const value = `${String(hour).padStart(2, '0')}:00`;
  return { value, label: value };
});

export function SearchFilters({
  filters,
  locations,
  locationsLoading,
  onChange,
  onReset,
}: SearchFiltersProps) {
  const { language, tx } = useLanguage();
  const todayStr = toVnParts(new Date()).dateStr;
  const districts = locations.find((location) => location.city === filters.city)?.districts ?? [];
  const toHours = TO_HOURS.filter(({ value }) => !filters.from || value > filters.from);
  const selectedSport = SPORTS.find((sport) => sport === filters.sport) as Sport | undefined;

  const activeChips: ActiveFilterChip[] = [];
  if (selectedSport) {
    activeChips.push({
      key: 'sport',
      label: `${tx('Môn', 'Sport')}: ${getSportLabel(selectedSport, language)}`,
      onRemove: () => onChange({ sport: undefined }),
    });
  }
  if (filters.q?.trim()) {
    activeChips.push({
      key: 'q',
      label: `${tx('Từ khóa', 'Keyword')}: "${filters.q.trim()}"`,
      onRemove: () => onChange({ q: undefined }),
    });
  }
  if (filters.city) {
    activeChips.push({
      key: 'city',
      label: `${tx('Thành phố', 'City')}: ${filters.city}`,
      onRemove: () => onChange({ city: undefined, district: undefined }),
    });
  }
  if (filters.district) {
    activeChips.push({
      key: 'district',
      label: `${tx('Quận / huyện', 'District')}: ${filters.district}`,
      onRemove: () => onChange({ district: undefined }),
    });
  }
  if (filters.date) {
    activeChips.push({
      key: 'date',
      label: `${tx('Ngày', 'Date')}: ${formatDate(filters.date)}`,
      onRemove: () => onChange({ date: undefined, from: undefined, to: undefined }),
    });
  }
  if (filters.date && (filters.from || filters.to)) {
    const range =
      filters.from && filters.to
        ? `${filters.from} – ${filters.to}`
        : filters.from
          ? tx(`Từ ${filters.from}`, `From ${filters.from}`)
          : tx(`Đến ${filters.to}`, `Until ${filters.to}`);
    activeChips.push({
      key: 'time',
      label: `${tx('Giờ', 'Time')}: ${range}`,
      onRemove: () => onChange({ from: undefined, to: undefined }),
    });
  }

  return (
    <section
      className={styles.panel}
      role="search"
      aria-label={tx('Bộ lọc tìm sân', 'Court search filters')}
    >
      <div className={styles.heading}>
        <div className={styles.headingTitle}>
          <h2>{tx('Bộ lọc tìm sân', 'Court search filters')}</h2>
          {activeChips.length > 0 && (
            <span className={styles.filterCount}>
              {tx(
                `${activeChips.length} đang áp dụng`,
                `${activeChips.length} active`,
              )}
            </span>
          )}
        </div>
        <Button
          icon={<ReloadOutlined aria-hidden="true" />}
          onClick={onReset}
          disabled={activeChips.length === 0 && (filters.sort ?? 'rating') === 'rating'}
        >
          {tx('Đặt lại', 'Reset')}
        </Button>
      </div>
      <div className={styles.sports} role="group" aria-label={tx('Môn thể thao', 'Sport')}>
        <Button
          className={styles.sportButton}
          aria-pressed={!filters.sport}
          icon={<AppstoreOutlined aria-hidden="true" />}
          onClick={() => onChange({ sport: undefined })}
        >
          {tx('Tất cả', 'All')}
        </Button>
        {SPORTS.map((sport) => (
          <Button
            key={sport}
            className={styles.sportButton}
            aria-pressed={filters.sport === sport}
            icon={<SportIcon sport={sport} size={20} decorative />}
            onClick={() => onChange({ sport: filters.sport === sport ? undefined : sport })}
          >
            {getSportLabel(sport, language)}
          </Button>
        ))}
      </div>
      <div className={styles.grid}>
        <FilterField
          htmlFor="search-keyword"
          label={tx('Tên sân hoặc địa chỉ', 'Venue name or address')}
          icon={<SearchOutlined aria-hidden="true" />}
          className={styles.keyword}
        >
          <Input
            id="search-keyword"
            size="large"
            allowClear
            autoComplete="off"
            placeholder={tx('Nhập tên sân, địa chỉ…', 'Enter venue name, address…')}
            value={filters.q ?? ''}
            maxLength={200}
            onChange={(event) => onChange({ q: event.target.value || undefined })}
          />
        </FilterField>
        <FilterField
          htmlFor="search-city"
          label={tx('Thành phố', 'City')}
          icon={<EnvironmentOutlined aria-hidden="true" />}
          className={styles.location}
        >
          <Select
            id="search-city"
            size="large"
            allowClear
            placeholder={tx('Tất cả thành phố', 'All cities')}
            loading={locationsLoading}
            value={filters.city}
            options={locations.map(({ city }) => ({ value: city, label: city }))}
            onChange={(city) => onChange({ city, district: undefined })}
          />
        </FilterField>
        <FilterField
          htmlFor="search-district"
          label={tx('Quận / huyện', 'District')}
          icon={<EnvironmentOutlined aria-hidden="true" />}
          className={styles.location}
        >
          <Select
            id="search-district"
            size="large"
            allowClear
            placeholder={
              filters.city
                ? tx('Tất cả quận / huyện', 'All districts')
                : tx('Chọn thành phố trước', 'Select a city first')
            }
            disabled={!filters.city}
            value={filters.district}
            options={districts.map((district) => ({ value: district, label: district }))}
            onChange={(district) => onChange({ district })}
          />
        </FilterField>
        <FilterField
          htmlFor="search-date"
          label={tx('Ngày chơi', 'Play date')}
          icon={<CalendarOutlined aria-hidden="true" />}
          className={styles.date}
        >
          <Input
            id="search-date"
            type="date"
            size="large"
            min={todayStr}
            value={filters.date ?? ''}
            onChange={(event) =>
              onChange(
                event.target.value
                  ? { date: event.target.value }
                  : { date: undefined, from: undefined, to: undefined },
              )
            }
          />
        </FilterField>
        <FilterField
          htmlFor="search-from"
          label={tx('Từ giờ', 'From')}
          icon={<ClockCircleOutlined aria-hidden="true" />}
        >
          <Select
            id="search-from"
            size="large"
            allowClear
            placeholder={
              filters.date ? tx('Chọn giờ', 'Select time') : tx('Chọn ngày', 'Pick date')
            }
            disabled={!filters.date}
            value={filters.from}
            options={FROM_HOURS}
            onChange={(from: string | undefined) =>
              onChange(
                from && filters.to && from >= filters.to ? { from, to: undefined } : { from },
              )
            }
          />
        </FilterField>
        <FilterField
          htmlFor="search-to"
          label={tx('Đến giờ', 'To')}
          icon={<ClockCircleOutlined aria-hidden="true" />}
        >
          <Select
            id="search-to"
            size="large"
            allowClear
            placeholder={
              filters.date ? tx('Chọn giờ', 'Select time') : tx('Chọn ngày', 'Pick date')
            }
            disabled={!filters.date}
            value={filters.to}
            options={toHours}
            onChange={(to) => onChange({ to })}
          />
        </FilterField>
      </div>
      {activeChips.length > 0 && (
        <div
          className={styles.activeChips}
          aria-label={tx('Bộ lọc đang áp dụng', 'Active filters')}
        >
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              className={styles.activeChip}
              onClick={chip.onRemove}
              aria-label={tx(`Bỏ lọc ${chip.label}`, `Remove filter ${chip.label}`)}
            >
              <span>{chip.label}</span>
              <CloseOutlined aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
      <p className={styles.note}>
        {filters.date
          ? tx(
              'Khung giờ hiển thị theo giờ Việt Nam.',
              'Time slots are shown in Vietnam time (GMT+7).',
            )
          : tx(
              'Chọn ngày chơi để tìm sân theo khung giờ.',
              'Select a play date to filter by time slot.',
            )}
      </p>
    </section>
  );
}
