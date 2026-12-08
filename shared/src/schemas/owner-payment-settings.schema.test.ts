import { describe, expect, it } from 'vitest';
import { ownerPaymentSettingsSchema } from './owner-payment-settings.schema';

describe('ownerPaymentSettingsSchema', () => {
  it('preserves leading zeros and trims the account and bank names', () => {
    expect(
      ownerPaymentSettingsSchema.parse({ accountNumber: ' 001234 ', bankName: '  ACB ' }),
    ).toEqual({ accountNumber: '001234', bankName: 'ACB' });
  });

  it('rejects invalid account numbers and caller-supplied owner IDs', () => {
    expect(
      ownerPaymentSettingsSchema.safeParse({ accountNumber: '12ABC', bankName: 'ACB' }).success,
    ).toBe(false);
    expect(
      ownerPaymentSettingsSchema.safeParse({
        accountNumber: '001234',
        bankName: 'ACB',
        ownerId: 'another-owner',
      }).success,
    ).toBe(false);
  });
});
