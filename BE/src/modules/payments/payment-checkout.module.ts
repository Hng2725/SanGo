import { Module } from '@nestjs/common';
import { BankHubModule } from '../bank-hub/bank-hub.module';
import { BookingsModule } from '../bookings/bookings.module';
import { RecurringModule } from '../recurring/recurring.module';
import { PaymentFinalizationService } from './payment-finalization.service';
import { PaymentsController } from './payments.controller';
import { BankHubCallbacksController } from './bank-hub-callbacks.controller';
import { PaymentsModule } from './payments.module';

@Module({
  imports: [PaymentsModule, BookingsModule, RecurringModule, BankHubModule],
  controllers: [PaymentsController, BankHubCallbacksController],
  providers: [PaymentFinalizationService],
})
export class PaymentCheckoutModule {}
