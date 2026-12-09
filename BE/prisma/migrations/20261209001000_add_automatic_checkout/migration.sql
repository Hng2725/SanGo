ALTER TABLE "BookingPayment"
  ADD COLUMN "checkoutRequest" JSONB,
  ADD COLUMN "completionFailedAt" TIMESTAMPTZ(3);
