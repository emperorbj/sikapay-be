import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { days } from '@nestjs/throttler';
import { TransactionStatus } from '../generated/prisma/client.js';
import { recordSettlement } from '../ledger/ledger.js';
import { PrismaService } from '../prisma/prisma.service.js';

const SETTLEMENT_DELAY = days(1);
const BATCH_SIZE = 100;

// Refunded payments are settled too, for whatever is left of them.
const PAID_STATUSES: TransactionStatus[] = [
  'SUCCESS',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
];

@Injectable()
export class SettlementService {
  private readonly logger = new Logger(SettlementService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_HOUR, { waitForCompletion: true })
  async settleDuePayments(): Promise<void> {
    const dueBefore = new Date(Date.now() - SETTLEMENT_DELAY);
    let lastId: string | undefined;
    let settled = 0;

    while (true) {
      const payments = await this.prisma.transaction.findMany({
        where: {
          // Moves past payments that failed, so they wait for the next run.
          id: { gt: lastId },
          status: { in: PAID_STATUSES },
          settledAt: null,
          statusChanges: {
            some: { to: 'SUCCESS', createdAt: { lte: dueBefore } },
          },
        },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: BATCH_SIZE,
      });
      if (payments.length === 0) break;

      for (const { id } of payments) {
        try {
          if (await this.settle(id)) settled++;
        } catch (error) {
          this.logger.error(
            `Could not settle payment ${id}`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }
      lastId = payments[payments.length - 1].id;
    }

    if (settled > 0) this.logger.log(`Settled ${settled} payments`);
  }

  private settle(id: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      // Matches nothing if another run has already settled this payment.
      const [payment] = await tx.transaction.updateManyAndReturn({
        where: { id, status: { in: PAID_STATUSES }, settledAt: null },
        data: { settledAt: new Date() },
        select: {
          merchantId: true,
          amount: true,
          fee: true,
          refundedAmount: true,
        },
      });
      if (!payment) return false;

      const { merchantId, amount, fee, refundedAmount } = payment;
      if (fee === null) throw new Error('A successful payment has no fee');

      await recordSettlement(tx, {
        transactionId: id,
        merchantId,
        amount: amount - fee - refundedAmount,
      });
      return true;
    });
  }
}
