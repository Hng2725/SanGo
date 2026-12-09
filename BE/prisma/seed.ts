import { PrismaClient } from '@prisma/client';
import { seedUsers } from './seed/users.seed';
import { seedVenues } from './seed/venues.seed';
import { seedAdminDemo } from './seed/admin-demo.seed';
import { seedBookings } from './seed/bookings.seed';
import { seedReviewsAndComplaints } from './seed/reviews-complaints.seed';
const prisma = new PrismaClient();
async function main(): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.auditLog.deleteMany();
    await tx.paymentTransaction.deleteMany();
    await tx.complaint.deleteMany();
    await tx.review.deleteMany();
    await tx.slotLock.deleteMany();
    await tx.bookingHold.deleteMany();
    await tx.booking.deleteMany();
    await tx.bookingPayment.deleteMany();
    await tx.recurringSeries.deleteMany();
    await tx.maintenanceBlock.deleteMany();
    await tx.priceRule.deleteMany();
    await tx.openingHour.deleteMany();
    await tx.court.deleteMany();
    await tx.venue.deleteMany();
    await tx.user.deleteMany();
  });
  await seedUsers(prisma);
  await seedVenues(prisma);
  await seedAdminDemo(prisma);
  await seedBookings(prisma);
  await seedReviewsAndComplaints(prisma);
}
main()
  .catch((error) => {
    process.stderr.write(String(error));
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
