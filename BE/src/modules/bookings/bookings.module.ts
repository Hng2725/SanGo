import { Module } from '@nestjs/common';
import { PricingModule } from '../pricing/pricing.module';
import { MaintenanceModule } from '../maintenance/maintenance.module';
import { PaymentsModule } from '../payments/payments.module';
import { BookingsController, OwnerWalkInBookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { SlotLockService } from './slot-lock.service';

@Module({
  imports: [PricingModule, MaintenanceModule, PaymentsModule],
  controllers: [BookingsController, OwnerWalkInBookingsController],
  providers: [BookingsService, SlotLockService],
  exports: [BookingsService, SlotLockService],
})
export class BookingsModule {}
