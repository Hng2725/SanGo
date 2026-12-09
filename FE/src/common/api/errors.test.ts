import { describe, expect, it } from 'vitest';
import { getBookingStatusLabel } from '@/common/i18n/labels';
import { getErrorCode, getErrorMessage } from './errors';

const body = {
  statusCode: 409,
  error: 'Conflict',
  code: 'EMAIL_TAKEN',
  message: 'Email đã được đăng ký',
  path: '/api/auth/register',
  timestamp: '2026-11-17T00:00:00Z',
};

describe('API error display', () => {
  it('reads a direct API error', () => {
    expect(getErrorMessage(body)).toBe(body.message);
    expect(getErrorCode(body)).toBe('EMAIL_TAKEN');
  });
  it('reads an RTK Query error envelope', () => {
    expect(getErrorMessage({ status: 409, data: body })).toBe(body.message);
    expect(getErrorCode({ data: body })).toBe('EMAIL_TAKEN');
  });
  it('falls back for transport errors', () => {
    expect(getErrorMessage({ status: 'FETCH_ERROR' })).toBe('Không kết nối được máy chủ');
    expect(getErrorCode(null)).toBeUndefined();
  });
  it('returns bilingual messages for TOO_MANY_REQUESTS and HTTP 429', () => {
    const rateLimitBody = {
      statusCode: 429,
      error: 'Too Many Requests',
      code: 'TOO_MANY_REQUESTS' as const,
      message: 'Quá nhiều yêu cầu',
      path: '/api/auth/login',
      timestamp: '2026-11-17T00:00:00Z',
    };
    expect(getErrorMessage(rateLimitBody, 'vi')).toBe('Quá nhiều yêu cầu');
    expect(getErrorMessage(rateLimitBody, 'en')).toContain('Too many requests');
    expect(getErrorCode({ status: 429 })).toBe('TOO_MANY_REQUESTS');
    expect(getErrorMessage({ status: 429 }, 'vi')).toContain('Quá nhiều yêu cầu');
    expect(getErrorMessage({ status: 429 }, 'en')).toContain('Too many requests');
  });
  it('formats NO_SHOW booking status in Vietnamese and English', () => {
    expect(getBookingStatusLabel('NO_SHOW', 'vi')).toBe('Không đến sân');
    expect(getBookingStatusLabel('NO_SHOW', 'en')).toBe('No-show');
  });
});
