import { Module } from '@nestjs/common';
import { TransactionsModule } from '../transactions/transactions.module.js';
import { MockProviderController } from './mock-provider.controller.js';
import { MockProviderService } from './mock-provider.service.js';

@Module({
  imports: [TransactionsModule],
  controllers: [MockProviderController],
  providers: [MockProviderService],
})
export class MockProviderModule {}
