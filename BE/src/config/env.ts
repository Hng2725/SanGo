import { z } from 'zod';
export const envSchema = z.object({
  DATABASE_URL: z.string().url(),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  JWT_SECRET: z.string().min(16),
  JWT_EXPIRES_IN: z.string().default('1d'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  APP_URL: z.string().url().default('http://localhost:5173'),
  PUBLIC_API_URL: z
    .string()
    .url()
    .regex(/^https?:\/\//)
    .optional(),
  MAIL_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  MAIL_PROVIDER: z.enum(['smtp', 'brevo']).default('smtp'),
  MAIL_FROM: z.string().default('SanGo <no-reply@sango.local>'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().default(1025),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  BREVO_API_KEY: z.string().default(''),
  SEPAY_WEBHOOK_SECRET: z.string().optional(),
  SEPAY_BANK_HUB_MODE: z.enum(['sandbox', 'production']).optional(),
  SEPAY_BANK_HUB_CLIENT_ID: z.string().trim().min(1).optional(),
  SEPAY_BANK_HUB_CLIENT_SECRET: z.string().trim().min(1).optional(),
  SEPAY_BANK_HUB_IPN_KEY: z.string().trim().min(1).optional(),
  SEPAY_BANK_HUB_EVENT_SECRET: z.string().trim().min(1).optional(),
  SEPAY_OWNER_ID: z.string().optional(),
  SEPAY_ACCOUNT_NUMBER: z
    .string()
    .regex(/^\d{1,34}$/)
    .optional(),
  SEPAY_BANK_BIN: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
});
export type Env = z.infer<typeof envSchema>;
