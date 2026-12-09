import { z } from 'zod';

export const bankHubIpnSchema = z.object({
  transaction_id: z.string().min(1).max(128),
  account_number: z.string().regex(/^\d{1,34}$/),
  bank_account_xid: z.string().min(1).max(128),
  transaction_date: z.string().min(1).max(40),
  content: z.string().max(4096),
  transfer_type: z.enum(['credit', 'debit']),
  amount: z.number().int().nonnegative().max(2_147_483_647),
});

export const bankHubEventSchema = z.object({
  event: z.string().min(1).max(100),
  metadata: z.object({ bank_account_xid: z.string().min(1).max(128).optional() }),
});

export type BankHubIpnInput = z.infer<typeof bankHubIpnSchema>;
