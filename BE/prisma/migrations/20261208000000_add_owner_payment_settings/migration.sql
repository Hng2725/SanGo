CREATE TABLE "OwnerPaymentSettings" (
    "ownerId" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "bankName" TEXT NOT NULL,
    "qrImage" BYTEA,
    "qrMimeType" TEXT,

    CONSTRAINT "OwnerPaymentSettings_pkey" PRIMARY KEY ("ownerId")
);

ALTER TABLE "OwnerPaymentSettings" ADD CONSTRAINT "OwnerPaymentSettings_ownerId_fkey"
    FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
