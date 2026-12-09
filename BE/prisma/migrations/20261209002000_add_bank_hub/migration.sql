CREATE TABLE "BankHubConnection" (
    "ownerId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "companyXid" TEXT NOT NULL,
    "accountXid" TEXT,
    "accountNumber" TEXT,
    "bankBin" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "BankHubConnection_pkey" PRIMARY KEY ("ownerId", "mode"),
    CONSTRAINT "BankHubConnection_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "BankHubConnection_mode_companyXid_key" ON "BankHubConnection"("mode", "companyXid");
CREATE UNIQUE INDEX "BankHubConnection_mode_accountXid_key" ON "BankHubConnection"("mode", "accountXid");

ALTER TABLE "BookingPayment" ADD COLUMN "bankHubMode" TEXT, ADD COLUMN "bankHubAccountXid" TEXT;
