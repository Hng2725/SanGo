import clsx, { type ClassValue } from 'clsx';
import { toVnParts } from '@sango/shared';
import type { Language } from '@/common/contexts/LanguageContext';
export const cn = (...values: ClassValue[]) => clsx(values);
export function formatCurrency(value: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(value)} ₫`;
}
export function formatCompactCurrency(value: number, language: Language = 'vi'): string {
  if (value >= 1_000_000_000) {
    const unit = language === 'en' ? 'B ₫' : 'tỷ ₫';
    return `${(value / 1_000_000_000).toLocaleString(language === 'en' ? 'en-US' : 'vi-VN', { maximumFractionDigits: 1 })} ${unit}`;
  }
  if (value >= 1_000_000) {
    const unit = language === 'en' ? 'M ₫' : 'tr ₫';
    return `${(value / 1_000_000).toLocaleString(language === 'en' ? 'en-US' : 'vi-VN', { maximumFractionDigits: 1 })} ${unit}`;
  }
  return formatCurrency(value);
}
export function formatDate(value: string | Date): string {
  const { dateStr } = toVnParts(new Date(value));
  const [year, month, day] = dateStr.split('-');
  return `${day}/${month}/${year}`;
}
export function formatDateTime(value: string | Date): string {
  const parts = toVnParts(new Date(value));
  return `${formatDate(value)} ${String(Math.floor(parts.minuteOfDay / 60)).padStart(2, '0')}:${String(parts.minuteOfDay % 60).padStart(2, '0')}`;
}
export function formatTimeRange(startAt: string | Date, endAt: string | Date): string {
  return `${formatDateTime(startAt)} – ${formatDateTime(endAt)}`;
}
