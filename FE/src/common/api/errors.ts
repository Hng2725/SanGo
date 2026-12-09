import { isApiErrorBody, type ErrorCode } from '@sango/shared';
import type { Language } from '@/common/contexts/LanguageContext';
import { getErrorCodeEnMessage } from '@/common/i18n/labels';

const RATE_LIMIT_MESSAGE: Record<Language, string> = {
  vi: 'Quá nhiều yêu cầu. Vui lòng thử lại sau ít phút.',
  en: 'Too many requests. Please wait a moment and try again.',
};

const FALLBACK_MESSAGES: Partial<Record<ErrorCode, Record<Language, string>>> = {
  TOO_MANY_REQUESTS: RATE_LIMIT_MESSAGE,
};

function hasNumericStatus(error: unknown, status: number): boolean {
  return typeof error === 'object' && error !== null && 'status' in error && error.status === status;
}

export function getErrorMessage(error: unknown, language: Language = 'vi'): string {
  if (isApiErrorBody(error)) {
    if (language === 'en') return getErrorCodeEnMessage(error.code);
    return error.message || FALLBACK_MESSAGES[error.code]?.vi || 'Đã xảy ra lỗi';
  }
  if (typeof error === 'object' && error !== null && 'data' in error && isApiErrorBody(error.data)) {
    if (language === 'en') return getErrorCodeEnMessage(error.data.code);
    return error.data.message || FALLBACK_MESSAGES[error.data.code]?.vi || 'Đã xảy ra lỗi';
  }
  if (hasNumericStatus(error, 429)) {
    return RATE_LIMIT_MESSAGE[language];
  }
  return language === 'en' ? 'Unable to connect to the server' : 'Không kết nối được máy chủ';
}

export function getErrorCode(error: unknown): ErrorCode | undefined {
  if (isApiErrorBody(error)) return error.code;
  if (typeof error === 'object' && error !== null && 'data' in error && isApiErrorBody(error.data)) {
    return error.data.code;
  }
  if (hasNumericStatus(error, 429)) return 'TOO_MANY_REQUESTS';
  return undefined;
}
