import { Module } from '@nestjs/common';
import { SettlementService } from './settlement.service.js';
import { WalletController } from './wallet.controller.js';
import { WalletService } from './wallet.service.js';

@Module({
  controllers: [WalletController],
  providers: [WalletService, SettlementService],
  exports: [WalletService],
})
export class WalletModule {}
