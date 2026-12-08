import { Module } from '@nestjs/common';
import { VenuesModule } from '../venues/venues.module';
import { OwnerPaymentSettingsController } from './owner-payment-settings.controller';
import { OwnerPaymentSettingsService } from './owner-payment-settings.service';
import { StatsController } from './stats.controller';
import { StatsService } from './stats.service';

@Module({
  imports: [VenuesModule],
  controllers: [StatsController, OwnerPaymentSettingsController],
  providers: [StatsService, OwnerPaymentSettingsService],
  exports: [StatsService, OwnerPaymentSettingsService],
})
export class StatsModule {}
