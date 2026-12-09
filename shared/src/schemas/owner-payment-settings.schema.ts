import { z } from 'zod';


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
  })
  .strict();

export type OwnerPaymentSettingsInput = z.infer<typeof ownerPaymentSettingsSchema>;
