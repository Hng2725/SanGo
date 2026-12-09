import { isApiErrorBody, type ErrorCode } from '@sango/shared';
import type { Language } from '@/common/contexts/LanguageContext';
import { getErrorCodeEnMessage } from '@/common/i18n/labels';

export function getErrorMessage(error: unknown, language: Language = 'vi'): string {
  if (isApiErrorBody(error)) {
    return language === 'en' ? getErrorCodeEnMessage(error.code) : error.message;
  }
  if (typeof error === 'object' && error !== null && 'data' in error && isApiErrorBody(error.data)) {
    return language === 'en' ? getErrorCodeEnMessage(error.data.code) : error.data.message;
  }
  return language === 'en' ? 'Unable to connect to the server' : 'Không kết nối được máy chủ';
}
export function getErrorCode(error: unknown): ErrorCode | undefined {
  if (isApiErrorBody(error)) return error.code;
  if (typeof error === 'object' && error !== null && 'data' in error && isApiErrorBody(error.data)) return error.data.code;
  return undefined;
}
