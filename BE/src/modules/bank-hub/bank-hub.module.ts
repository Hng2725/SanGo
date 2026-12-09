import { Module } from '@nestjs/common';
import { BankHubClient } from './bank-hub.client';
import { BankHubController } from './bank-hub.controller';
import { BankHubService } from './bank-hub.service';

@Module({
  controllers: [BankHubController],
  providers: [BankHubClient, BankHubService],
  exports: [BankHubService],
})
export class BankHubModule {}
