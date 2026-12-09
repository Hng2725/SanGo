import { useState, type FormEvent } from 'react';
import { Button, Input, Select } from 'antd';
import {
  AppstoreOutlined,
  CalendarOutlined,
  EnvironmentOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  addDaysToDateStr,
  SPORTS,
  toVnParts,
  type LocationDto,
  type SearchVenuesQuery,
  type Sport,
} from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { getSportLabel } from '@/common/i18n/labels';
import styles from './QuickSearchForm.module.css';
import { FilterField } from '@/components/forms/FilterField';

interface QuickSearchFormProps {
  date: string;
  onDateChange: (date: string) => void;
  locations: LocationDto[];
  locationsLoading?: boolean;
  onSearch: (filters: Partial<SearchVenuesQuery>) => void;
}

export function QuickSearchForm({
  date,
  onDateChange,
  locations,
  locationsLoading,
  onSearch,
}: QuickSearchFormProps) {
  const { language, tx } = useLanguage();
  const [sport, setSport] = useState<Sport>();
  const [city, setCity] = useState<string>();
  const nowParts = toVnParts(new Date());
  const todayStr = nowParts.dateStr;
  const tomorrowStr = addDaysToDateStr(todayStr, 1);
  const daysToWeekend = nowParts.dayOfWeek === 6 ? 1 : 6 - nowParts.dayOfWeek;
  const weekendStr = addDaysToDateStr(todayStr, daysToWeekend);
  const weekendLabel =
    nowParts.dayOfWeek === 6
      ? tx('Chủ nhật', 'Sunday')
      : tx('Cuối tuần', 'This weekend');

  const datePresets = [
    { key: 'today', label: tx('Hôm nay', 'Today'), value: todayStr },
    { key: 'tomorrow', label: tx('Ngày mai', 'Tomorrow'), value: tomorrowStr },
    ...(weekendStr !== tomorrowStr
      ? [{ key: 'weekend', label: weekendLabel, value: weekendStr }]
      : []),
    { key: 'any', label: tx('Bất kỳ ngày nào', 'Any date'), value: '' },
  ];

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSearch({ sport, city, date: date || undefined });
  };

  return (
    <form className={styles.form} aria-label={tx('Tìm sân', 'Find courts')} onSubmit={submit}>
      <div className={styles.fields}>
        <FilterField
          htmlFor="home-sport"
          label={tx('Môn thể thao', 'Sport')}
          icon={<AppstoreOutlined aria-hidden="true" />}
        >
          <Select<Sport>
            id="home-sport"
            allowClear
            size="large"
            placeholder={tx('Tất cả các môn', 'All sports')}
            value={sport}
            onChange={setSport}
            options={SPORTS.map((value) => ({ value, label: getSportLabel(value, language) }))}
          />
        </FilterField>
        <FilterField
          htmlFor="home-city"
          label={tx('Khu vực', 'Area')}
          icon={<EnvironmentOutlined aria-hidden="true" />}
        >
          <Select
            id="home-city"
            allowClear
            size="large"
            placeholder={tx('Tất cả thành phố', 'All cities')}
            value={city}
            onChange={setCity}
            loading={locationsLoading}
            options={locations.map(({ city }) => ({ value: city, label: city }))}
          />
        </FilterField>
        <FilterField
          htmlFor="home-date"
          label={tx('Ngày chơi', 'Play date')}
          icon={<CalendarOutlined aria-hidden="true" />}
        >
          <Input
            id="home-date"
            type="date"
            size="large"
            min={todayStr}
            value={date}
            onChange={(event) => onDateChange(event.target.value)}
          />
        </FilterField>
        <Button
          className={styles.submit}
          type="primary"
          htmlType="submit"
          size="large"
          icon={<SearchOutlined aria-hidden="true" />}
        >
          {tx('Tìm sân', 'Find courts')}
        </Button>
      </div>
      <div
        className={styles.presets}
        role="group"
        aria-label={tx('Chọn nhanh ngày chơi', 'Quick play date selection')}
      >
        <span className={styles.presetLabel}>{tx('Chọn nhanh:', 'Quick pick:')}</span>
        {datePresets.map((preset) => (
          <button
            key={preset.key}
            type="button"
            className={styles.presetChip}
            aria-pressed={date === preset.value}
            onClick={() => onDateChange(preset.value)}
          >
            {preset.label}
          </button>
        ))}
      </div>
    </form>
  );
}
