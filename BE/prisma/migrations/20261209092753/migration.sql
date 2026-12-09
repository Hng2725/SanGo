-- DropForeignKey
ALTER TABLE "ComplaintNotification" DROP CONSTRAINT "ComplaintNotification_complaintId_fkey";

-- DropForeignKey
ALTER TABLE "ComplaintNotification" DROP CONSTRAINT "ComplaintNotification_userId_fkey";

-- AddForeignKey
ALTER TABLE "ComplaintNotification" ADD CONSTRAINT "ComplaintNotification_complaintId_fkey" FOREIGN KEY ("complaintId") REFERENCES "Complaint"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComplaintNotification" ADD CONSTRAINT "ComplaintNotification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
