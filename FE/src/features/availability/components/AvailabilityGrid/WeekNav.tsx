import React from 'react';
import { Button, DatePicker, Space, Tooltip } from 'antd';
import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { addDaysToDateStr, startOfWeekDateStr, toVnParts } from '@sango/shared';
import { useMediaQuery } from '@/common/hooks/useMediaQuery';
import { formatDate } from '@/common/utils/format';
import { useAvailabilityGridContext, useGridLanguage } from './AvailabilityGridContext';
import styles from './AvailabilityGrid.module.css';

export interface WeekNavProps {
  weekStart: string;
  onChange: (newWeekStart: string) => void;
}

export const WeekNav: React.FC<WeekNavProps> = ({ weekStart, onChange }) => {
  const { mode } = useAvailabilityGridContext();
  const { tx } = useGridLanguage();
  const compact = useMediaQuery('(max-width: 575px)');

  const todayStr = toVnParts(new Date()).dateStr;
  const currentWeekMonday = startOfWeekDateStr(todayStr);
  const weekEnd = addDaysToDateStr(weekStart, 6);
  const isCurrentWeek = weekStart === currentWeekMonday;

  // Mode customer không cho lùi về tuần đã qua
  const canGoPrev = mode === 'owner' || weekStart > currentWeekMonday;

  const handlePrev = () => {
    if (!canGoPrev) return;
    onChange(addDaysToDateStr(weekStart, -7));
  };

  const handleToday = () => {
    onChange(currentWeekMonday);
  };

  const handleNext = () => {
    onChange(addDaysToDateStr(weekStart, 7));
  };

  const handleDateJump = (picked: dayjs.Dayjs | null) => {
    if (!picked) return;
    const targetWeek = startOfWeekDateStr(picked.format('YYYY-MM-DD'));
    if (mode === 'customer' && targetWeek < currentWeekMonday) {
      onChange(currentWeekMonday);
      return;
    }
    onChange(targetWeek);
  };

  const prevLabel = tx('Tuần trước', 'Previous week');
  const nextLabel = tx('Tuần sau', 'Next week');

  return (
    <div className={styles.weekNav}>
      <Space.Compact className={styles.weekNavGroup} size={compact ? 'large' : 'middle'}>
        <Tooltip title={compact ? prevLabel : undefined}>
          <Button
            icon={<LeftOutlined aria-hidden="true" />}
            onClick={handlePrev}
            disabled={!canGoPrev}
            aria-label={prevLabel}
          >
            {!compact && prevLabel}
          </Button>
        </Tooltip>
        <Button
          className={styles.todayButton}
          onClick={handleToday}
          aria-pressed={isCurrentWeek}
        >
          {tx('Hôm nay', 'Today')}
        </Button>
        <Tooltip title={compact ? nextLabel : undefined}>
          <Button onClick={handleNext} aria-label={nextLabel}>
            {!compact && `${nextLabel} `}
            <RightOutlined aria-hidden="true" />
          </Button>
        </Tooltip>
      </Space.Compact>
      <div className={styles.weekJump}>
        <span className={styles.weekRange}>
          {formatDate(weekStart)} – {formatDate(weekEnd)}
        </span>
        <DatePicker
          size={compact ? 'large' : 'middle'}
          format="DD/MM/YYYY"
          allowClear={false}
          value={dayjs(weekStart)}
          aria-label={tx('Chọn ngày để nhảy tới tuần', 'Pick a date to jump to its week')}
          disabledDate={
            mode === 'customer'
              ? (current) => Boolean(current && current.format('YYYY-MM-DD') < todayStr)
              : undefined
          }
          onChange={handleDateJump}
          className={styles.weekDatePicker}
        />
      </div>
    </div>
  );
};
