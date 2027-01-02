import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { hours } from '@nestjs/throttler';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { TransactionsService } from './../src/transactions/transactions.service.js';
import { SettlementService } from './../src/wallet/settlement.service.js';
import { WalletService } from './../src/wallet/wallet.service.js';
import { deleteLedgerEntries } from './delete-ledger-entries.js';

describe('Settlement (e2e)', () => {
  const merchantIds: string[] = [];
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let settlement: SettlementService;
  let merchantId: string;

  // Makes a ₦5,000 payment that succeeded some hours ago.
  const pay = async (hoursAgo: number) => {
    const transactions = app.get(TransactionsService);
    const { reference } = await transactions.initialize(merchantId, {
      amount: 500_000,
      customerEmail: 'customer@example.com',
    });
    const { id } = await transactions.verify(merchantId, reference);
    await prisma.$transaction((tx) =>
      transactions.changeStatus(tx, id, 'SUCCESS'),
    );
    await prisma.transactionStatusChange.updateMany({
      where: { transactionId: id },
      data: { createdAt: new Date(Date.now() - hours(hoursAgo)) },
    });
    return id;
  };
  const balances = async () => {
    const wallet = await app.get(WalletService).getBalances(merchantId);
    return [wallet.pendingBalance, wallet.availableBalance];
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    settlement = app.get(SettlementService);
  });

  beforeEach(async () => {
    const merchant = await prisma.merchant.create({
      data: { businessName: 'Test Shop' },
    });
    merchantId = merchant.id;
    merchantIds.push(merchantId);
  });

  afterAll(async () => {
    const where = { merchantId: { in: merchantIds } };
    await deleteLedgerEntries(prisma, merchantIds);
    await prisma.transactionStatusChange.deleteMany({
      where: { transaction: where },
    });
    await prisma.transaction.deleteMany({ where });
    await prisma.merchant.deleteMany({ where: { id: { in: merchantIds } } });
    await app.close();
  });

  it('makes money available 24 hours after a payment succeeds', async () => {
    await pay(25);
    await pay(23);
    expect(await balances()).toEqual([965_000, 0]);

    await settlement.settleDuePayments();

    expect(await balances()).toEqual([482_500, 482_500]);
  });

  it('settles each payment only once', async () => {
    const id = await pay(25);

    await Promise.all([
      settlement.settleDuePayments(),
      settlement.settleDuePayments(),
    ]);
    await settlement.settleDuePayments();

    expect(await balances()).toEqual([0, 482_500]);
    const entries = await prisma.ledgerEntry.count({
      where: { transactionId: id },
    });
    expect(entries).toBe(5); // 3 for the payment, 2 for the settlement
  });

  it('carries on after a failure and tries again next time', async () => {
    const broken = await pay(25);
    await pay(25);
    await prisma.transaction.update({
      where: { id: broken },
      data: { fee: null },
    });

    await settlement.settleDuePayments();
    expect(await balances()).toEqual([482_500, 482_500]);

    await prisma.transaction.update({
      where: { id: broken },
      data: { fee: 17_500 },
    });
    await settlement.settleDuePayments();
    expect(await balances()).toEqual([0, 965_000]);
  });
});
