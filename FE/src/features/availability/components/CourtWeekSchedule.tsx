import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { Alert, App, Button, Tabs, Tooltip, Typography } from 'antd';
import { CompressOutlined, ExpandOutlined } from '@ant-design/icons';
import {
  MAX_SLOTS_PER_BOOKING,
  SLOT_MINUTES,
  formatMinute,
  toVnParts,
  type AvailabilitySlot,
  type CourtSummaryDto,
} from '@sango/shared';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useMediaQuery } from '@/common/hooks/useMediaQuery';
import { getSportLabel } from '@/common/i18n/labels';
import { formatCurrency, formatDate } from '@/common/utils/format';
import { getErrorMessage } from '@/common/api/errors';
import { EmptyState } from '@/components/feedback/EmptyState';
import { SportIcon } from '@/components/icons/SportIcon';
import { selectCurrentUser, selectIsAuthenticated } from '@/features/auth/model/authSlice';
import {
  draftStarted,
  holdAttached,
  draftCleared,
} from '@/features/booking/model/bookingDraftSlice';
import { useCreateHoldMutation } from '@/features/booking/api/holdApi';
import { useCourtWeekAvailability } from '../hooks/useCourtWeekAvailability';
import { useSlotSelection } from '../hooks/useSlotSelection';
import { AvailabilityGrid, SlotCell } from './AvailabilityGrid';
import { availabilityApi } from '../api/availabilityApi';
import './AvailabilitySchedule.css';

export interface BookingDraftPayload {
  venue: { id: string; slug: string; name: string };
  court: CourtSummaryDto;
  slots: {
    startAt: string;
    endAt: string;
    price: number;
    label: string | null;
  }[];
}

export interface CourtWeekScheduleProps {
  venue: { id: string; slug: string; name: string };
  courts: CourtSummaryDto[];
  onBook?: (draftPayload: BookingDraftPayload) => void;
}

const PENDING_SELECTION_KEY = 'sango.pendingSlotSelection';
const PENDING_SELECTION_TTL_MS = 15 * 60 * 1000;

interface PendingSlotSelection {
  venueId: string;
  courtId: string;
  weekStart: string;
  startAts: string[];
  savedAt: number;
}

function readPendingSelection(venueId: string): PendingSlotSelection | null {
  try {
    const raw = sessionStorage.getItem(PENDING_SELECTION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingSlotSelection>;
    if (
      parsed.venueId !== venueId ||
      typeof parsed.courtId !== 'string' ||
      typeof parsed.weekStart !== 'string' ||
      !Array.isArray(parsed.startAts) ||
      typeof parsed.savedAt !== 'number' ||
      Date.now() - parsed.savedAt > PENDING_SELECTION_TTL_MS
    ) {
      return null;
    }
    return parsed as PendingSlotSelection;
  } catch {
    return null;
  }
}

function savePendingSelection(payload: PendingSlotSelection): void {
  try {
    sessionStorage.setItem(PENDING_SELECTION_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota/privacy errors
  }
}

function clearPendingSelection(): void {
  try {
    sessionStorage.removeItem(PENDING_SELECTION_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export const CourtWeekSchedule: React.FC<CourtWeekScheduleProps> = ({ venue, courts, onBook }) => {
  const { language, tx } = useLanguage();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const initialDateParam = searchParams.get('date') ?? undefined;

  const dispatch = useAppDispatch();
  const user = useAppSelector(selectCurrentUser);
  const isAuthenticated = useAppSelector(selectIsAuthenticated);

  const [pendingSelection] = useState<PendingSlotSelection | null>(() =>
    readPendingSelection(venue.id),
  );
  const restoredPendingRef = useRef(false);

  const [selectedCourtId, setSelectedCourtId] = useState<string>(() => {
    if (pendingSelection && courts.some((c) => c.id === pendingSelection.courtId)) {
      return pendingSelection.courtId;
    }
    return courts[0]?.id ?? '';
  });
  const [isExpanded, setIsExpanded] = useState(false);
  const isMobile = useMediaQuery('(max-width: 767px)');
  const expandButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isExpanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsExpanded(false);
        expandButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isExpanded]);

  const currentCourt = useMemo(
    () => courts.find((c) => c.id === selectedCourtId) ?? courts[0],
    [courts, selectedCourtId],
  );

  const {
    weekStart,
    setWeekStart,
    data: weekData,
    isFetching,
    isError,
    error: availabilityError,
    refetch,
  } = useCourtWeekAvailability({
    courtId: currentCourt?.id ?? '',
    initialDateStr: pendingSelection?.weekStart ?? initialDateParam,
  });

  // Bảng ánh xạ startAt -> ngày hoạt động để kiểm tra 2 khung có thuộc cùng ngày hoạt động hay không
  const slotDayMap = useMemo(() => {
    const map = new Map<string, string>();
    if (weekData?.days) {
      for (const day of weekData.days) {
        for (const slot of day.slots) {
          map.set(slot.startAt, day.date);
        }
      }
    }
    return map;
  }, [weekData]);

  const {
    selected,
    isSelected,
    toggle,
    replaceSelection,
    clear,
    error: selectionError,
  } = useSlotSelection<AvailabilitySlot>({
    scope: `${currentCourt?.id ?? ''}|${weekStart}`,
    getKey: (s) => s.startAt,
    isSelectable: (s) => s.status === 'AVAILABLE' || s.status === 'HELD_BY_ME',
    isAdjacent: (a, b) => {
      if (a.endAt !== b.startAt) return false;
      const dayA = slotDayMap.get(a.startAt);
      const dayB = slotDayMap.get(b.startAt);
      if (dayA && dayB) return dayA === dayB;
      return true;
    },
    max: MAX_SLOTS_PER_BOOKING,
    maxExceededMessage: (max) =>
      tx(
        `Chỉ được chọn tối đa ${max} khung giờ liên tiếp.`,
        `You can select at most ${max} consecutive slots.`,
      ),
  });

  // Xóa lựa chọn khi đổi sân con hoặc đổi tuần
  const handleCourtChange = useCallback(
    (courtId: string) => {
      setSelectedCourtId(courtId);
      clear();
    },
    [clear],
  );

  const handleWeekChange = useCallback(
    (newWeekStart: string) => {
      setWeekStart(newWeekStart);
      clear();
    },
    [setWeekStart, clear],
  );

  // Tính tổng tiền tạm tính = Σ price
  const totalPrice = useMemo(
    () => selected.reduce((sum, s) => sum + (s.price ?? 0), 0),
    [selected],
  );

  const summaryParts = useMemo(() => {
    if (selected.length === 0) return null;
    const first = selected[0];
    const last = selected[selected.length - 1];
    const operatingDate =
      slotDayMap.get(first.startAt) ?? toVnParts(new Date(first.startAt)).dateStr;
    const startLabel = formatMinute(first.minuteOfDay);
    const endLabel = formatMinute(last.minuteOfDay + SLOT_MINUTES);
    const durationText = tx(
      `${selected.length} giờ`,
      selected.length === 1 ? '1 hr' : `${selected.length} hrs`,
    );
    return {
      date: formatDate(operatingDate),
      range: `${startLabel} – ${endLabel}`,
      duration: durationText,
    };
  }, [selected, slotDayMap, tx]);

  const isOwnerOrAdmin = user?.role === 'OWNER' || user?.role === 'ADMIN';
  const isCustomer = isAuthenticated && user?.role === 'CUSTOMER';

  // Khôi phục khung giờ khách đã chọn trước khi được chuyển sang trang đăng nhập
  useEffect(() => {
    if (
      restoredPendingRef.current ||
      !isCustomer ||
      !pendingSelection ||
      !weekData ||
      weekData.court.id !== pendingSelection.courtId ||
      weekData.weekStart !== pendingSelection.weekStart
    ) {
      return;
    }
    restoredPendingRef.current = true;
    clearPendingSelection();
    const targetKeys = new Set(pendingSelection.startAts);
    const matched = weekData.days
      .flatMap((day) => day.slots)
      .filter((slot) => targetKeys.has(slot.startAt) && (slot.status === 'AVAILABLE' || slot.status === 'HELD_BY_ME'))
      .sort((a, b) => a.startAt.localeCompare(b.startAt));
    if (matched.length > 0) {
      replaceSelection(matched);
      void message.info(
        tx(
          'Đã khôi phục khung giờ bạn chọn trước khi đăng nhập.',
          'Restored the time slots you selected before signing in.',
        ),
      );
    }
  }, [isCustomer, pendingSelection, weekData, replaceSelection, message, tx]);

  const [createHold, { isLoading: isCreatingHold }] = useCreateHoldMutation();

  const handleBookClick = async () => {
    if (selected.length === 0 || !currentCourt) return;

    if (!isAuthenticated) {
      savePendingSelection({
        venueId: venue.id,
        courtId: currentCourt.id,
        weekStart,
        startAts: selected.map((s) => s.startAt),
        savedAt: Date.now(),
      });
      const redirectUrl = encodeURIComponent(`${location.pathname}${location.search}`);
      navigate(`/login?redirect=${redirectUrl}`, { viewTransition: true });
      return;
    }

    const draftPayload: BookingDraftPayload = {
      venue: { id: venue.id, slug: venue.slug, name: venue.name },
      court: currentCourt,
      slots: selected.map((s) => ({
        startAt: s.startAt,
        endAt: s.endAt,
        price: s.price ?? 0,
        label: s.label,
      })),
    };

    if (onBook) {
      onBook(draftPayload);
      return;
    }

    // dispatch draftStarted trước
    dispatch(draftStarted(draftPayload));

    // Tạo hold
    const first = selected[0];
    const last = selected[selected.length - 1];
    try {
      const hold = await createHold({
        courtId: currentCourt.id,
        startAt: first.startAt,
        endAt: last.endAt,
      }).unwrap();

      dispatch(holdAttached({ holdId: hold.id, holdExpiresAt: hold.expiresAt }));
    } catch (err: unknown) {
      const apiErr = err as { status?: number };
      if (apiErr?.status === 409) {
        void message.warning(
          tx(
            'Khung giờ vừa bị giữ. Vui lòng chọn khung khác.',
            'This time slot was just held. Please select another slot.',
          ),
        );
        dispatch(availabilityApi.util.invalidateTags(['Availability']));
        clear();
      } else {
        void message.error(getErrorMessage(err, language));
      }
      dispatch(draftCleared());
      return;
    }

    navigate('/booking/checkout', { viewTransition: true });
  };

  const handleRecurringClick = () => {
    if (selected.length === 0 || !currentCourt) return;
    const first = selected[0];
    const operatingDate =
      slotDayMap.get(first.startAt) ?? toVnParts(new Date(first.startAt)).dateStr;
    const params = new URLSearchParams({
      courtId: currentCourt.id,
      date: operatingDate,
      startMinute: String(first.minuteOfDay),
      slotCount: String(selected.length),
    });
    navigate(`/me/recurring/new?${params.toString()}`, { viewTransition: true });
  };

  if (courts.length === 0) {
    return (
      <div className="availability-schedule">
        <EmptyState
          description={tx(
            'Cụm sân này hiện chưa có sân con đang hoạt động.',
            'This venue currently has no active courts.',
          )}
        />
      </div>
    );
  }

  return (
    <>
      {isExpanded && (
        <div
          className="availability-schedule-backdrop"
          aria-hidden="true"
          onClick={() => {
            setIsExpanded(false);
            expandButtonRef.current?.focus();
          }}
        />
      )}
      <div
        className={`availability-schedule${isExpanded ? ' availability-schedule-expanded' : ''}`}
        role={isExpanded ? 'dialog' : undefined}
        aria-modal={isExpanded ? true : undefined}
        aria-label={isExpanded ? tx('Lịch trống mở rộng', 'Expanded availability schedule') : undefined}
      >
        <Tabs
          className="availability-schedule-tabs"
          activeKey={currentCourt?.id}
          onChange={handleCourtChange}
          tabBarExtraContent={
            !isMobile ? (
              <Button
                ref={expandButtonRef}
                type="text"
                className="availability-expand-btn"
                icon={
                  isExpanded ? (
                    <CompressOutlined aria-hidden="true" />
                  ) : (
                    <ExpandOutlined aria-hidden="true" />
                  )
                }
                onClick={() => setIsExpanded((value) => !value)}
              >
                {isExpanded ? tx('Thu nhỏ', 'Collapse') : tx('Phóng to lịch', 'Expand')}
              </Button>
            ) : undefined
          }
          items={courts.map((c) => ({
            key: c.id,
            label: (
              <Tooltip title={getSportLabel(c.sport, language)}>
                <span className="availability-court-tab">
                  <SportIcon sport={c.sport} size={15} decorative />
                  <span>{c.name}</span>
                </span>
              </Tooltip>
            ),
          }))}
        />

        {selectionError && (
          <Alert
            type="warning"
            showIcon
            title={selectionError}
            className="availability-schedule-alert"
          />
        )}

        {isError && (
          <Alert
            type="error"
            showIcon
            className="availability-schedule-alert"
            title={getErrorMessage(availabilityError, language)}
            action={<Button onClick={() => void refetch()}>{tx('Thử lại', 'Retry')}</Button>}
          />
        )}

        <AvailabilityGrid
          data={weekData}
          mode="customer"
          isFetching={isFetching}
          hasError={isError}
          isSelected={isSelected}
        >
          <AvailabilityGrid.Toolbar>
            <AvailabilityGrid.WeekNav weekStart={weekStart} onChange={handleWeekChange} />
            <AvailabilityGrid.Legend />
          </AvailabilityGrid.Toolbar>

          <AvailabilityGrid.Table
            renderCell={(slot, { day, isSelected: cellSelected }) => (
              <SlotCell
                slot={slot}
                selected={cellSelected}
                dayLabel={`${day.dayLabel} ${day.shortDateLabel}`}
                onClick={toggle}
              />
            )}
          />
        </AvailabilityGrid>

        {/* Thanh tóm tắt khung đã chọn & nút hành động */}
        <div
          className="availability-summary-bar"
          data-active={selected.length > 0 ? 'true' : 'false'}
          aria-live="polite"
        >
          <div className="availability-summary-info">
            {summaryParts ? (
              <>
                <div className="availability-summary-range" data-testid="selected-summary-range">
                  <span className="num">{summaryParts.date}</span>
                  <span className="num">{summaryParts.range}</span>
                  <span className="availability-summary-duration">{summaryParts.duration}</span>
                </div>
                <Typography.Text
                  className="availability-summary-total"
                  data-testid="selected-summary-total"
                >
                  {tx(
                    `Tổng tạm tính: ${formatCurrency(totalPrice)}`,
                    `Estimated total: ${formatCurrency(totalPrice)}`,
                  )}
                </Typography.Text>
              </>
            ) : (
              <Typography.Text type="secondary">
                {tx(
                  `Chọn các khung giờ trống liên tiếp trên lưới để đặt sân (tối đa ${MAX_SLOTS_PER_BOOKING} giờ).`,
                  `Select consecutive available slots on the grid to book (up to ${MAX_SLOTS_PER_BOOKING} hrs).`,
                )}
              </Typography.Text>
            )}
          </div>

          <div className="availability-summary-actions">
            {selected.length > 0 && (
              <Button type="text" onClick={clear}>
                {tx('Bỏ chọn', 'Clear selection')}
              </Button>
            )}

            {isCustomer && selected.length > 0 && (
              <Button size="large" onClick={handleRecurringClick}>
                {tx('Đặt cố định hàng tuần', 'Book recurring weekly')}
              </Button>
            )}

            {!isOwnerOrAdmin && (
              <Button
                type="primary"
                size="large"
                className="availability-book-btn"
                disabled={selected.length === 0 || isFetching || isError}
                loading={isCreatingHold}
                onClick={handleBookClick}
              >
                {tx('Đặt sân', 'Book court')}
              </Button>
            )}
          </div>
        </div>
      </div>
    </>
  );
};
