import { Module } from '@nestjs/common';
import { TransactionsModule } from '../transactions/transactions.module.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { RefundPolicy } from './refund.policy.js';
import { RefundsController } from './refunds.controller.js';
import { RefundsService } from './refunds.service.js';

@Module({
  imports: [TransactionsModule, WalletModule],
  controllers: [RefundsController],
  providers: [RefundsService, RefundPolicy],
})
export class RefundsModule {}
