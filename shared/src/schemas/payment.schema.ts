import { z } from 'zod';

export const paymentCodeSchema = z.string().regex(/^SG[0-9A-F]{16}$/);

export const sePayTransferSchema = z.object({
  id: z.number().int().nonnegative().safe(),
  gateway: z.string().min(1),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/),
  accountNumber: z.string().regex(/^\d{1,34}$/),
  code: z.string().nullish(),
  content: z.string(),
  transferType: z.enum(['in', 'out']),
  transferAmount: z.number().int().nonnegative().max(2_147_483_647),
});

export type SePayTransferInput = z.infer<typeof sePayTransferSchema>;

export const resolvePaymentReviewSchema = z.object({
  resolutionNote: z
    .string()
    .trim()
    .min(3, 'Ghi chú xử lý tối thiểu 3 ký tự')
    .max(500, 'Ghi chú xử lý tối đa 500 ký tự'),
});
export type ResolvePaymentReviewInput = z.infer<typeof resolvePaymentReviewSchema>;
