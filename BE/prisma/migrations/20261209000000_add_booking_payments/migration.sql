CREATE TABLE "BookingPayment" (
    "code" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "quoteKey" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "bankBin" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "verificationEnabled" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "submittedAt" TIMESTAMPTZ(3),
    "transactionId" TEXT,
    "transferAt" TIMESTAMPTZ(3),
    "receivedAmount" INTEGER,
    "paidAt" TIMESTAMPTZ(3),
    CONSTRAINT "BookingPayment_pkey" PRIMARY KEY ("code")
);

CREATE UNIQUE INDEX "BookingPayment_transactionId_key" ON "BookingPayment"("transactionId");
CREATE INDEX "BookingPayment_customerId_quoteKey_idx" ON "BookingPayment"("customerId", "quoteKey");

ALTER TABLE "Booking" ADD COLUMN "paymentCode" TEXT;
CREATE INDEX "Booking_paymentCode_idx" ON "Booking"("paymentCode");
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_paymentCode_fkey"
  FOREIGN KEY ("paymentCode") REFERENCES "BookingPayment"("code") ON DELETE SET NULL ON UPDATE CASCADE;
