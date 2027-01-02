import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Webhooks } from '@nestjs/webhooks';
import { Prisma } from '../generated/prisma/client.js';
import { recordRefund } from '../ledger/ledger.js';
import { recordAtProvider } from '../mock-provider/provider-records.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { canChangeStatus } from '../transactions/transaction-status.js';
import { TransactionsService } from '../transactions/transactions.service.js';
import { WalletService } from '../wallet/wallet.service.js';
import type { WebhookEvent } from '../webhooks/webhook-events.js';
import { CreateRefundDto } from './dto/create-refund.dto.js';
import { RefundDto } from './dto/refund-response.dto.js';

@Injectable()
export class RefundsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transactions: TransactionsService,
    private readonly wallet: WalletService,
    private readonly webhooks: Webhooks<Prisma.TransactionClient>,
  ) {}

  create(merchantId: string, dto: CreateRefundDto): Promise<RefundDto> {
    const { reference } = dto;

    return this.prisma.$transaction(async (tx) => {
      // One refund at a time per merchant, so two can't spend the same balance.
      // NO KEY lets new payments for this merchant carry on.
      await tx.$queryRaw`SELECT id FROM merchants WHERE id = ${merchantId}::uuid FOR NO KEY UPDATE`;
      // Stops the settlement job from moving this payment's money meanwhile.
      await tx.$queryRaw`SELECT id FROM transactions WHERE reference = ${reference} AND merchant_id = ${merchantId}::uuid FOR NO KEY UPDATE`;

      const payment = await tx.transaction.findUnique({
        where: { reference, merchantId },
        select: {
          id: true,
          amount: true,
          refundedAmount: true,
          currency: true,
          status: true,
          settledAt: true,
        },
      });
      if (!payment) throw new NotFoundException('Transaction not found');

      const { id: transactionId, currency, status, settledAt } = payment;
      if (!canChangeStatus(status, 'REFUNDED')) {
        throw new ConflictException(`A ${status} payment cannot be refunded`);
      }

      const refundable = payment.amount - payment.refundedAmount;
      const amount = dto.amount ?? refundable;
      if (amount > refundable) {
        throw new ConflictException(
          `Only ${refundable} kobo of this payment can still be refunded`,
        );
      }

      const balances = await this.wallet.getBalances(merchantId, tx);
      const balance = settledAt
        ? balances.availableBalance
        : balances.pendingBalance;
      if (amount > balance) {
        throw new ConflictException(
          `Your ${settledAt ? 'available' : 'pending'} balance is too low for this refund`,
        );
      }

      const refund = await tx.refund.create({
        data: { transactionId, amount },
        select: { id: true, createdAt: true },
      });
      await tx.transaction.update({
        where: { id: transactionId },
        data: { refundedAmount: { increment: amount } },
      });
      await this.transactions.changeStatus(
        tx,
        transactionId,
        amount === refundable ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
      );
      await recordRefund(tx, {
        transactionId,
        merchantId,
        account: settledAt ? 'MERCHANT_AVAILABLE' : 'MERCHANT_PENDING',
        amount,
      });

      await recordAtProvider(tx, {
        merchantId,
        reference,
        type: 'REFUND',
        amount,
      });

      const details = { ...refund, reference, amount, currency };
      await this.webhooks.dispatch(tx, {
        type: 'refund.processed' satisfies WebhookEvent,
        tenant: merchantId,
        data: details,
      });
      return details;
    });
  }
}
