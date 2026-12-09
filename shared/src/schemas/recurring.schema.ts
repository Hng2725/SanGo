import { z } from 'zod';
import { MAX_SLOTS_PER_BOOKING } from '../constants/time';
import { dateStrSchema, idSchema, phoneVnSchema } from './common.schema';
import { paymentCodeSchema } from './payment.schema';

export const recurringBaseSchema = z.object({
  courtId: idSchema,
  firstDate: dateStrSchema,
  startMinute: z.number().int().min(0).max(1740).multipleOf(60),
  slotCount: z.number().int().min(1).max(MAX_SLOTS_PER_BOOKING),
  weeks: z.number().int().min(1).max(12),
});

export const recurringPreviewSchema = recurringBaseSchema;
export type RecurringPreviewInput = z.infer<typeof recurringPreviewSchema>;

export const recurringPaymentSchema = recurringPreviewSchema.extend({
  skipConflicts: z.boolean().default(false),
});
const recurringDatesSchema = z.array(dateStrSchema).min(1).max(12);
const recurringTotalSchema = z.number().int().nonnegative();
export const recurringHoldIdsSchema = z.array(idSchema).min(1).max(12);
export const recurringHoldSchema = recurringPaymentSchema.extend({
  expectedDates: recurringDatesSchema,
  expectedTotalPrice: recurringTotalSchema,
});
export type RecurringHoldInput = z.infer<typeof recurringHoldSchema>;

const requiredPhoneMessage = 'Vui lòng nhập số điện thoại trước khi đặt sân';

export const createRecurringSchema = recurringPaymentSchema.extend({
  contactPhone: z
    .string({ required_error: requiredPhoneMessage })
    .trim()
    .refine((phone) => phoneVnSchema.safeParse(phone).success, (phone) => ({
      message: phone ? 'Số điện thoại không hợp lệ' : requiredPhoneMessage,
    })),
  note: z.string().trim().max(500).optional(),
  expectedTotalPrice: recurringTotalSchema.optional(),
  expectedDates: recurringDatesSchema.optional(),
  holdIds: recurringHoldIdsSchema.optional(),
  paymentCode: paymentCodeSchema.optional(),
});
export type CreateRecurringInput = z.infer<typeof createRecurringSchema>;

export const recurringCheckoutSchema = recurringPaymentSchema.extend({
  expectedDates: recurringDatesSchema.optional(),
  expectedTotalPrice: recurringTotalSchema.optional(),
  contact: createRecurringSchema.pick({ contactPhone: true, note: true }).optional(),
});
export type RecurringPaymentInput = z.infer<typeof recurringCheckoutSchema>;
