-- AlterEnum
ALTER TYPE "ComplaintStatus" ADD VALUE IF NOT EXISTS 'WAITING_CUSTOMER';

-- CreateEnum
CREATE TYPE "ComplaintType" AS ENUM ('COURT_QUALITY', 'SERVICE_ATTITUDE', 'WRONG_TIME_OR_COURT', 'PAYMENT_REFUND', 'OWNER_CANCELLED', 'OTHER');

-- CreateEnum
CREATE TYPE "ComplaintDesiredResolution" AS ENUM ('FULL_REFUND', 'PARTIAL_REFUND', 'RESCHEDULE', 'NOTE_ONLY');

-- CreateEnum
CREATE TYPE "ComplaintResolutionType" AS ENUM ('FULL_REFUND', 'PARTIAL_REFUND', 'RESCHEDULE', 'APOLOGY_OR_EXPLANATION', 'NO_ACTION');

-- CreateEnum
CREATE TYPE "ComplaintRefundStatus" AS ENUM ('NONE', 'PENDING', 'COMPLETED');

-- CreateEnum
CREATE TYPE "ComplaintAttachmentType" AS ENUM ('IMAGE', 'VIDEO');

-- AlterTable
ALTER TABLE "Complaint"
ADD COLUMN "code" TEXT,
ADD COLUMN "type" "ComplaintType" NOT NULL DEFAULT 'OTHER',
ADD COLUMN "desiredResolution" "ComplaintDesiredResolution" NOT NULL DEFAULT 'NOTE_ONLY',
ADD COLUMN "requestedAmount" INTEGER,
ADD COLUMN "contactPhone" TEXT,
ADD COLUMN "resolutionType" "ComplaintResolutionType",
ADD COLUMN "refundAmount" INTEGER,
ADD COLUMN "refundStatus" "ComplaintRefundStatus" NOT NULL DEFAULT 'NONE',
ADD COLUMN "rejectReason" TEXT,
ADD COLUMN "internalNote" TEXT,
ADD COLUMN "firstRespondedAt" TIMESTAMP(3),
ADD COLUMN "firstResponseDueAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "dueAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "appealCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "appealedAt" TIMESTAMP(3),
ALTER COLUMN "title" DROP NOT NULL;

WITH numbered AS (
  SELECT "id", ROW_NUMBER() OVER (ORDER BY "createdAt" ASC, "id" ASC) AS number
  FROM "Complaint" WHERE "code" IS NULL
)
UPDATE "Complaint" AS c
SET "code" = 'KN-' || LPAD(numbered.number::TEXT, GREATEST(4, LENGTH(numbered.number::TEXT)), '0'),
    "firstResponseDueAt" = c."createdAt" + INTERVAL '24 hours',
    "dueAt" = c."createdAt" + INTERVAL '72 hours'
FROM numbered WHERE c."id" = numbered."id";

ALTER TABLE "Complaint" ALTER COLUMN "code" SET NOT NULL;

-- CreateTable
CREATE TABLE "ComplaintAttachment" (
    "id" TEXT NOT NULL,
    "complaintId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "type" "ComplaintAttachmentType" NOT NULL,
    "size" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ComplaintAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ComplaintEvent" (
    "id" TEXT NOT NULL,
    "complaintId" TEXT NOT NULL,
    "actorId" TEXT,
    "fromStatus" "ComplaintStatus",
    "toStatus" "ComplaintStatus" NOT NULL,
    "message" TEXT NOT NULL,
    "isInternal" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ComplaintEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Complaint_code_key" ON "Complaint"("code");
CREATE INDEX "Complaint_venueId_status_createdAt_idx" ON "Complaint"("venueId", "status", "createdAt");
CREATE INDEX "Complaint_bookingId_status_idx" ON "Complaint"("bookingId", "status");
CREATE INDEX "Complaint_dueAt_idx" ON "Complaint"("dueAt");
CREATE INDEX "ComplaintAttachment_complaintId_idx" ON "ComplaintAttachment"("complaintId");
CREATE INDEX "ComplaintEvent_complaintId_createdAt_idx" ON "ComplaintEvent"("complaintId", "createdAt");

-- AddForeignKey
ALTER TABLE "ComplaintAttachment" ADD CONSTRAINT "ComplaintAttachment_complaintId_fkey"
    FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ComplaintEvent" ADD CONSTRAINT "ComplaintEvent_complaintId_fkey"
    FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ComplaintEvent" ADD CONSTRAINT "ComplaintEvent_actorId_fkey"
    FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
