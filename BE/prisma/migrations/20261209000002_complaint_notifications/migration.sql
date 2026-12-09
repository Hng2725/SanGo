CREATE TABLE "ComplaintNotification" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "complaintId" TEXT NOT NULL REFERENCES "Complaint"("id") ON DELETE CASCADE,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "message" TEXT NOT NULL,
  "readAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ComplaintNotification_userId_readAt_createdAt_idx" ON "ComplaintNotification"("userId", "readAt", "createdAt");
