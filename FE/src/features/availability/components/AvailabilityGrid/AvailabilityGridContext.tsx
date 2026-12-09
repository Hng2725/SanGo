import { createContext, useContext } from 'react';
import type { AvailabilitySlot } from '@sango/shared';
import {
  useLanguage,
  type Language,
  type LanguageValue,
} from '@/common/contexts/LanguageContext';

export type AvailabilityGridMode = 'customer' | 'owner';

export interface GridDayColumn {
  date: string;
  isClosed: boolean;
  dayLabel: string;
  shortDateLabel: string;
  isToday: boolean;
}

export interface AvailabilityGridContextValue {
  days: GridDayColumn[];
  rows: number[];
  slotMap: Map<string, AvailabilitySlot>;
  mode: AvailabilityGridMode;
  isFetching: boolean;
  hasError: boolean;
  isSelected: (slot: AvailabilitySlot, day: GridDayColumn) => boolean;
  activeMobileDate: string;
  setActiveMobileDate: (date: string) => void;
}

export const AvailabilityGridContext = createContext<AvailabilityGridContextValue | null>(null);

export function useAvailabilityGridContext(): AvailabilityGridContextValue {
  const ctx = useContext(AvailabilityGridContext);
  if (!ctx) {
    throw new Error('AvailabilityGrid sub-components must be used within <AvailabilityGrid>');
  }
  return ctx;
}

const FALLBACK_GRID_LANGUAGE: Pick<LanguageValue, 'language' | 'tx'> = {
  language: 'vi' as Language,
  tx: (viText) => viText,
};

export function useGridLanguage(): Pick<LanguageValue, 'language' | 'tx'> {
  try {
    return useLanguage();
  } catch {
    return FALLBACK_GRID_LANGUAGE;
  }
}
