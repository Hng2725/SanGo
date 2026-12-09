import { z } from 'zod';
import { createBookingSchema } from './booking.schema';
import { createRecurringSchema } from './recurring.schema';

export const checkoutContactSchema = createBookingSchema.innerType().pick({ contactPhone: true, note: true });
export type CheckoutContactInput = z.infer<typeof checkoutContactSchema>;

export const checkoutRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('booking'), input: createBookingSchema }),
  z.object({ kind: z.literal('recurring'), input: createRecurringSchema }),
]);
export type CheckoutRequest = z.infer<typeof checkoutRequestSchema>;
