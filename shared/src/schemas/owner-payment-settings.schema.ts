import { z } from 'zod';

export const MAX_PAYMENT_QR_BYTES = 1024 * 1024;
export const PAYMENT_QR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const PAYMENT_QR_FILE_ERROR = 'Chọn ảnh JPG, PNG hoặc WebP, dung lượng tối đa 1 MB.';

export const ownerPaymentSettingsSchema = z
  .object({
    accountNumber: z
      .string()
      .trim()
      .regex(/^\d{1,34}$/, 'Nhập số tài khoản gồm tối đa 34 chữ số.'),
    bankName: z
      .string()
      .trim()
      .min(1, 'Nhập tên ngân hàng.')
      .max(100, 'Tên ngân hàng tối đa 100 ký tự.'),
    qrAction: z.literal('remove').optional(),
  })
  .strict();

export type OwnerPaymentSettingsInput = z.infer<typeof ownerPaymentSettingsSchema>;
