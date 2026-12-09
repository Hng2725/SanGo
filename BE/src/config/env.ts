import { z } from 'zod';

const BANK_HUB_KEYS = [
  'SEPAY_BANK_HUB_MODE',
  'SEPAY_BANK_HUB_CLIENT_ID',
  'SEPAY_BANK_HUB_CLIENT_SECRET',
  'SEPAY_BANK_HUB_IPN_KEY',
  'SEPAY_BANK_HUB_EVENT_SECRET',
] as const;

export const envSchema = z
  .object({
    DATABASE_URL: z.string().url(),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    TRUST_PROXY: z.string().trim().optional(),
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
    MAIL_FROM: z.string().trim().default('SanGo <no-reply@sango.local>'),
    SMTP_HOST: z.string().default('localhost'),
    SMTP_PORT: z.coerce.number().int().default(1025),
    SMTP_SECURE: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) => (value === undefined ? undefined : value === 'true')),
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
  })
  .superRefine((env, ctx) => {
    if (env.MAIL_ENABLED && env.MAIL_PROVIDER === 'brevo' && !env.BREVO_API_KEY.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['BREVO_API_KEY'],
        message: 'BREVO_API_KEY là bắt buộc khi MAIL_ENABLED=true và MAIL_PROVIDER=brevo',
      });
    }
    const configuredBankHub = BANK_HUB_KEYS.filter((key) => Boolean(env[key]));
    if (configuredBankHub.length > 0 && configuredBankHub.length < BANK_HUB_KEYS.length) {
      for (const key of BANK_HUB_KEYS) {
        if (!env[key]) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} là bắt buộc khi kích hoạt cấu hình SEPAY_BANK_HUB_*`,
          });
        }
      }
    }
  });
export type Env = z.infer<typeof envSchema>;
