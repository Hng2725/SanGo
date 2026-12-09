import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Alert, Button, Segmented, Select, Skeleton, Tabs, Tooltip } from 'antd';
import {
  AppstoreOutlined,
  CalendarOutlined,
  CompressOutlined,
  DollarOutlined,
  ExpandOutlined,
  FilterOutlined,
  ToolOutlined,
} from '@ant-design/icons';
import { toVnParts, type AvailabilitySlot } from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useMediaQuery } from '@/common/hooks/useMediaQuery';
import { getSportLabel } from '@/common/i18n/labels';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { getErrorMessage } from '@/common/api/errors';
import { EmptyState } from '@/components/feedback/EmptyState';
import { FullPageSpinner } from '@/components/feedback/FullPageSpinner';
import { StatusDot } from '@/components/feedback/StatusDot';
import { SportIcon } from '@/components/icons/SportIcon';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import {
  AvailabilityGrid,
  OwnerSlotCell,
  useCourtWeekAvailability,
  useGetVenueDayQuery,
} from '@/features/availability';
import { BookingDetailDrawer } from '@/features/owner-bookings';
import {
  useGetOwnerVenueQuery,
  useListOwnerVenuesQuery,
} from '@/features/owner-venues/api/ownerVenueApi';
import { VenueDayScheduleGrid } from '../components/VenueDayScheduleGrid';
import styles from './OwnerSchedulePage.module.css';

type ScheduleViewMode = 'week' | 'day';

function countBookingsFromSlots(slots: readonly AvailabilitySlot[]) {
  const seen = new Map<string, string>();
  for (const slot of slots) {
    if (slot.status === 'BOOKED' && slot.booking) {
      seen.set(slot.booking.id, slot.booking.status);
    }
  }
  let pending = 0;
  let confirmed = 0;
  let completed = 0;
  for (const status of seen.values()) {
    if (status === 'PENDING') pending += 1;
    if (status === 'CONFIRMED') confirmed += 1;
    if (status === 'COMPLETED') completed += 1;
  }
  return { total: seen.size, pending, confirmed, completed };
}

export function OwnerSchedulePage() {
  const { language, tx } = useLanguage();
  const navigate = useNavigate();
  const isMobile = useMediaQuery('(max-width: 767px)');
  useDocumentTitle(tx('Lịch sân', 'Court schedule'));
  const venuesQuery = useListOwnerVenuesQuery();
  const venues = venuesQuery.data;
  const [chosenVenueId, setChosenVenueId] = useState('');
  const venueId = venues?.some((venue) => venue.id === chosenVenueId)
    ? chosenVenueId
    : (venues?.[0]?.id ?? '');
  const [chosenCourtId, setChosenCourtId] = useState('');
  const [viewMode, setViewMode] = useState<ScheduleViewMode>('week');
  const [selectedDate, setSelectedDate] = useState(() => toVnParts(new Date()).dateStr);
  const [pendingOnly, setPendingOnly] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const expandButtonRef = useRef<HTMLButtonElement | null>(null);

  const venueQuery = useGetOwnerVenueQuery(venueId, { skip: !venueId });
  const activeCourts = useMemo(
    () => venueQuery.currentData?.courts.filter((court) => court.isActive) ?? [],
    [venueQuery.currentData],
  );
  const courtId = activeCourts.some((court) => court.id === chosenCourtId)
    ? chosenCourtId
    : (activeCourts[0]?.id ?? '');

  const week = useCourtWeekAvailability({ courtId: viewMode === 'week' ? courtId : '' });
  const dayQuery = useGetVenueDayQuery(
    { venueId, date: selectedDate },
    { skip: !venueId || viewMode !== 'day', pollingInterval: 30000 },
  );
  const [bookingId, setBookingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isExpanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      // Nếu BookingDetailDrawer đang mở, để Escape chỉ đóng Drawer thay vì đóng cả chế độ phóng to
      if (event.key === 'Escape' && !bookingId) {
        setIsExpanded(false);
        expandButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isExpanded, bookingId]);

  const activeStats = useMemo(() => {
    if (viewMode === 'day') {
      if (!dayQuery.currentData) return null;
      const allSlots = dayQuery.currentData.courts.flatMap((item) => item.slots);
      return countBookingsFromSlots(allSlots);
    }
    if (!week.data) return null;
    const allSlots = week.data.days.flatMap((day) => day.slots);
    return countBookingsFromSlots(allSlots);
  }, [viewMode, week.data, dayQuery.currentData]);

  const highlightPendingOnly = pendingOnly && (activeStats?.pending ?? 0) > 0;
  const statsFetching = viewMode === 'day' ? dayQuery.isFetching : week.isFetching;

  // Bọc useCallback để giữ tham chiếu ổn định cho OwnerSlotCell (React.memo)
  const handleSlotClick = useCallback((slot: AvailabilitySlot) => {
    if (slot.status === 'BOOKED' && slot.booking) setBookingId(slot.booking.id);
  }, []);

  if (venuesQuery.isLoading) return <FullPageSpinner />;
  return (
    <>
      <PageHeader
        title={tx('Lịch sân', 'Court schedule')}
        description={tx(
          'Theo dõi lịch đặt và bảo trì; bấm vào đơn để xem và xử lý.',
          'Track bookings and maintenance; click a booking to view and manage it.',
        )}
      />
      <div className={styles.stack}>
        {venuesQuery.isError ? (
          <Alert
            type="error"
            showIcon
            title={getErrorMessage(venuesQuery.error, language)}
            action={
              <Button onClick={() => void venuesQuery.refetch()}>{tx('Thử lại', 'Retry')}</Button>
            }
          />
        ) : !venues?.length ? (
          <EmptyState
            description={tx(
              'Bạn chưa có cụm sân nào. Hãy tạo cụm sân và sân con để xem lịch.',
              "You don't have any venues yet. Create a venue and courts to view the schedule.",
            )}
            action={
              <Button
                type="primary"
                onClick={() => navigate('/owner/venues/new', { viewTransition: true })}
              >
                {tx('Tạo cụm sân', 'Create venue')}
              </Button>
            }
          />
        ) : (
          <>
            <div className={styles.controls}>
              <div className={styles.controlsLeft}>
                <div className={styles.venueField}>
                  <label htmlFor="owner-schedule-venue">{tx('Cụm sân', 'Venue')}</label>
                  <Select
                    id="owner-schedule-venue"
                    size="large"
                    value={venueId}
                    options={venues.map((venue) => ({ value: venue.id, label: venue.name }))}
                    onChange={(value) => {
                      setChosenVenueId(value);
                      setChosenCourtId('');
                      setBookingId(null);
                      setPendingOnly(false);
                    }}
                  />
                </div>
                <div className={styles.modeField}>
                  <span className={styles.fieldLabel}>{tx('Chế độ xem', 'View mode')}</span>
                  <Segmented<ScheduleViewMode>
                    size="large"
                    value={viewMode}
                    onChange={(value) => {
                      setViewMode(value);
                      setPendingOnly(false);
                    }}
                    options={[
                      {
                        value: 'week',
                        icon: <CalendarOutlined aria-hidden="true" />,
                        label: tx('Theo tuần', 'Weekly'),
                      },
                      {
                        value: 'day',
                        icon: <AppstoreOutlined aria-hidden="true" />,
                        label: tx('Theo ngày (tất cả sân)', 'Daily (all courts)'),
                      },
                    ]}
                  />
                </div>
              </div>

              <div
                className={styles.weekStats}
                aria-label={tx('Tóm tắt đơn đặt', 'Booking summary')}
                aria-busy={statsFetching || undefined}
              >
                {activeStats ? (
                  <>
                    <StatusDot
                      tone="warning"
                      label={tx(
                        `${activeStats.pending} chờ xác nhận`,
                        `${activeStats.pending} pending`,
                      )}
                    />
                    <StatusDot
                      tone="info"
                      label={tx(
                        `${activeStats.confirmed} đã xác nhận`,
                        `${activeStats.confirmed} confirmed`,
                      )}
                    />
                    {activeStats.completed > 0 && (
                      <StatusDot
                        tone="success"
                        label={tx(
                          `${activeStats.completed} hoàn thành`,
                          `${activeStats.completed} completed`,
                        )}
                      />
                    )}
                    <span>
                      {viewMode === 'day'
                        ? tx(`Tổng ${activeStats.total} đơn ngày này`, `${activeStats.total} total today`)
                        : tx(
                            `Tổng ${activeStats.total} đơn tuần này`,
                            `${activeStats.total} total this week`,
                          )}
                    </span>
                    {activeStats.pending > 0 && (
                      <Button
                        size="small"
                        type={highlightPendingOnly ? 'primary' : 'default'}
                        icon={<FilterOutlined aria-hidden="true" />}
                        aria-pressed={highlightPendingOnly}
                        onClick={() => setPendingOnly((v) => !v)}
                      >
                        {tx('Nổi bật chờ duyệt', 'Highlight pending')}
                      </Button>
                    )}
                  </>
                ) : (
                  <Skeleton.Input active size="small" className={styles.statsSkeleton} />
                )}
              </div>
            </div>
            {isExpanded && (
              <div
                className={styles.sectionBackdrop}
                aria-hidden="true"
                onClick={() => {
                  setIsExpanded(false);
                  expandButtonRef.current?.focus();
                }}
              />
            )}
            <div
              className={isExpanded ? styles.sectionExpanded : styles.sectionWrap}
              role={isExpanded ? 'dialog' : undefined}
              aria-modal={isExpanded ? true : undefined}
              aria-label={
                isExpanded ? tx('Lịch sân mở rộng', 'Expanded court schedule') : undefined
              }
            >
              <Section
                title={
                  viewMode === 'day'
                    ? tx('Lịch tất cả sân theo ngày', 'All courts daily schedule')
                    : tx('Lịch đặt sân theo tuần', 'Weekly booking schedule')
                }
                extra={
                  activeCourts.length > 0 && !isMobile ? (
                    <Button
                      ref={expandButtonRef}
                      type="text"
                      icon={
                        isExpanded ? (
                          <CompressOutlined aria-hidden="true" />
                        ) : (
                          <ExpandOutlined aria-hidden="true" />
                        )
                      }
                      onClick={() => setIsExpanded((value) => !value)}
                    >
                      {isExpanded
                        ? tx('Thu nhỏ', 'Collapse')
                        : tx('Phóng to lịch', 'Expand schedule')}
                    </Button>
                  ) : undefined
                }
              >
                {venueQuery.isError ? (
                  <Alert
                    type="error"
                    showIcon
                    title={getErrorMessage(venueQuery.error, language)}
                    action={
                      <Button onClick={() => void venueQuery.refetch()}>
                        {tx('Thử lại', 'Retry')}
                      </Button>
                    }
                  />
                ) : venueQuery.isFetching && !venueQuery.currentData ? (
                  <div className={styles.sectionLoading}>
                    <Skeleton active paragraph={{ rows: 6 }} />
                  </div>
                ) : !activeCourts.length ? (
                  <EmptyState
                    description={tx(
                      'Cụm sân này chưa có sân con nào đang hoạt động.',
                      'This venue has no active courts yet.',
                    )}
                    action={
                      <Button
                        type="primary"
                        onClick={() =>
                          navigate(`/owner/venues/${venueId}`, { viewTransition: true })
                        }
                      >
                        {tx('Quản lý sân con', 'Manage courts')}
                      </Button>
                    }
                  />
                ) : viewMode === 'day' ? (
                  <>
                    {dayQuery.isError && (
                      <Alert
                        type="error"
                        showIcon
                        className={styles.alert}
                        title={getErrorMessage(dayQuery.error, language)}
                        action={
                          <Button onClick={() => void dayQuery.refetch()}>
                            {tx('Thử lại', 'Retry')}
                          </Button>
                        }
                      />
                    )}
                    <VenueDayScheduleGrid
                      data={dayQuery.currentData}
                      date={selectedDate}
                      isFetching={dayQuery.isFetching}
                      hasError={dayQuery.isError}
                      highlightPendingOnly={highlightPendingOnly}
                      onDateChange={setSelectedDate}
                      onSlotClick={handleSlotClick}
                    />
                  </>
                ) : (
                  <>
                    <Tabs
                      activeKey={courtId}
                      onChange={setChosenCourtId}
                      tabBarExtraContent={
                        courtId ? (
                          <div className={styles.courtQuickActions}>
                            <Button
                              type="text"
                              size="small"
                              icon={<DollarOutlined aria-hidden="true" />}
                              onClick={() =>
                                navigate(`/owner/courts/${courtId}/pricing`, {
                                  viewTransition: true,
                                })
                              }
                            >
                              {tx('Bảng giá', 'Pricing')}
                            </Button>
                            <Button
                              type="text"
                              size="small"
                              icon={<ToolOutlined aria-hidden="true" />}
                              onClick={() =>
                                navigate(`/owner/courts/${courtId}/maintenance`, {
                                  viewTransition: true,
                                })
                              }
                            >
                              {tx('Khóa bảo trì', 'Maintenance')}
                            </Button>
                          </div>
                        ) : undefined
                      }
                      items={activeCourts.map((court) => ({
                        key: court.id,
                        label: (
                          <Tooltip title={getSportLabel(court.sport, language)}>
                            <span className={styles.courtTab}>
                              <SportIcon sport={court.sport} size={15} decorative />
                              <span>{court.name}</span>
                            </span>
                          </Tooltip>
                        ),
                      }))}
                    />
                    {week.isError && (
                      <Alert
                        type="error"
                        showIcon
                        className={styles.alert}
                        title={getErrorMessage(week.error, language)}
                        action={
                          <Button onClick={() => void week.refetch()}>
                            {tx('Thử lại', 'Retry')}
                          </Button>
                        }
                      />
                    )}
                    <AvailabilityGrid
                      data={week.data}
                      mode="owner"
                      isFetching={week.isFetching}
                      hasError={week.isError}
                    >
                      <AvailabilityGrid.Toolbar>
                        <AvailabilityGrid.WeekNav
                          weekStart={week.weekStart}
                          onChange={week.setWeekStart}
                        />
                        <AvailabilityGrid.Legend />
                      </AvailabilityGrid.Toolbar>
                      <AvailabilityGrid.Table
                        renderCell={(slot, { day, bookingSpan }) => {
                          const isPending =
                            slot.status === 'BOOKED' && slot.booking?.status === 'PENDING';
                          return (
                            <OwnerSlotCell
                              slot={slot}
                              dayLabel={`${day.dayLabel} ${day.shortDateLabel}`}
                              spanPosition={bookingSpan?.position}
                              spanHours={bookingSpan?.hours}
                              dimmed={highlightPendingOnly && !isPending}
                              onClick={handleSlotClick}
                            />
                          );
                        }}
                      />
                    </AvailabilityGrid>
                  </>
                )}
              </Section>
            </div>
          </>
        )}
      </div>
      <BookingDetailDrawer bookingId={bookingId} onClose={() => setBookingId(null)} />
    </>
  );
}

export default OwnerSchedulePage;
