import { Injectable } from '@nestjs/common';
import { PageQueryDto } from '../common/dto/page-query.dto.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  WALLET_ACCOUNTS,
  WalletDto,
  WalletEntryDto,
  WalletEntryPageDto,
} from './dto/wallet-response.dto.js';

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  // Adds up the ledger every time, so a balance can never disagree with it.
  // Inside a database transaction, pass it as db.
  async getBalances(
    merchantId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<WalletDto> {
    const totals = await db.ledgerEntry.groupBy({
      by: ['account', 'direction'],
      where: { merchantId, account: { in: [...WALLET_ACCOUNTS] } },
      _sum: { amount: true },
    });
    const balanceOf = (account: WalletEntryDto['account']): number =>
      totals
        .filter((total) => total.account === account)
        .reduce((balance, { direction, _sum }) => {
          const amount = _sum.amount ?? 0;
          return direction === 'CREDIT' ? balance + amount : balance - amount;
        }, 0);

    return {
      currency: 'NGN',
      pendingBalance: balanceOf('MERCHANT_PENDING'),
      availableBalance: balanceOf('MERCHANT_AVAILABLE'),
    };
  }

  async listEntries(
    merchantId: string,
    { limit, cursor }: PageQueryDto,
  ): Promise<WalletEntryPageDto> {
    // IDs are in time order, so sorting by ID gives newest first.
    const rows = await this.prisma.ledgerEntry.findMany({
      where: {
        merchantId,
        account: { in: [...WALLET_ACCOUNTS] },
        id: { lt: cursor },
      },
      select: {
        id: true,
        account: true,
        direction: true,
        amount: true,
        createdAt: true,
        transaction: { select: { reference: true } },
      },
      orderBy: { id: 'desc' },
      take: limit + 1, // one extra row tells us if there is another page
    });
    const data = rows.slice(0, limit).map(({ transaction, ...entry }) => ({
      ...entry,
      account: entry.account as WalletEntryDto['account'],
      reference: transaction.reference,
    }));

    return {
      data,
      nextCursor: rows.length > limit ? data[data.length - 1].id : null,
    };
  }
}
