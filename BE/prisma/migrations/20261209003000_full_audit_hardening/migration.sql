-- Full audit hardening migration: NO_SHOW, RefundStatus, PaymentTransaction, AuditLog,
-- Booking snapshots (cancelBeforeHours, sportSnapshot), tokenVersion, password reset,
-- Review soft-delete, BookingPayment review/resolution metadata & indexes.

ALTER TYPE "BookingStatus" ADD VALUE IF NOT EXISTS 'NO_SHOW';

CREATE TYPE "RefundStatus" AS ENUM ('NONE', 'PENDING', 'COMPLETED');
CREATE TYPE "PaymentTxStatus" AS ENUM ('MATCHED', 'UNDERPAID', 'OVERPAID', 'LATE', 'DUPLICATE');

ALTER TABLE "User"
  ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "passwordResetTokenHash" TEXT,
  ADD COLUMN "passwordResetExpiresAt" TIMESTAMPTZ(3);

CREATE TABLE "AuditLog" (
  "id" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "targetType" TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  "reason" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "AuditLog_targetType_targetId_idx" ON "AuditLog"("targetType", "targetId");
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

CREATE INDEX "Venue_status_avgRating_idx" ON "Venue"("status", "avgRating");

ALTER TABLE "Booking"
  ADD COLUMN "cancelBeforeHours" DOUBLE PRECISION NOT NULL DEFAULT 2,
  ADD COLUMN "sportSnapshot" "Sport",
  ADD COLUMN "refundStatus" "RefundStatus" NOT NULL DEFAULT 'NONE',
  ADD COLUMN "refundAmount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "refundedAt" TIMESTAMPTZ(3),
  ADD COLUMN "refundNote" TEXT,
  ADD COLUMN "cancelledByRole" "Role",
  ADD COLUMN "isWalkIn" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "walkInCustomerName" TEXT;

-- Backfill snapshots for existing bookings
UPDATE "Booking" b
SET "cancelBeforeHours" = v."cancelBeforeHours",
    "sportSnapshot" = c."sport"
FROM "Court" c
JOIN "Venue" v ON v."id" = c."venueId"
WHERE b."courtId" = c."id";

CREATE INDEX "Booking_status_startAt_idx" ON "Booking"("status", "startAt");

ALTER TABLE "BookingPayment"
  ADD COLUMN "failureReason" TEXT,
  ADD COLUMN "resolvedAt" TIMESTAMPTZ(3),
  ADD COLUMN "resolvedById" TEXT,
  ADD COLUMN "resolutionNote" TEXT;

ALTER TABLE "BookingPayment"
  ADD CONSTRAINT "BookingPayment_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "BookingPayment_verificationEnabled_paidAt_submittedAt_completionFailedAt_idx"
  ON "BookingPayment"("verificationEnabled", "paidAt", "submittedAt", "completionFailedAt");

CREATE TABLE "PaymentTransaction" (
  "id" TEXT NOT NULL,
  "paymentCode" TEXT NOT NULL,
  "providerTransactionId" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "transferAt" TIMESTAMPTZ(3) NOT NULL,
  "rawContent" TEXT,
  "status" "PaymentTxStatus" NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PaymentTransaction_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PaymentTransaction_paymentCode_fkey" FOREIGN KEY ("paymentCode") REFERENCES "BookingPayment"("code") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "PaymentTransaction_providerTransactionId_key" ON "PaymentTransaction"("providerTransactionId");
CREATE INDEX "PaymentTransaction_paymentCode_createdAt_idx" ON "PaymentTransaction"("paymentCode", "createdAt");

ALTER TABLE "Review"
  ADD COLUMN "ownerRepliedAt" TIMESTAMPTZ(3),
  ADD COLUMN "deletedAt" TIMESTAMPTZ(3);
