import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { ApiKeysService } from './../src/api-keys/api-keys.service.js';
import { AppModule } from './../src/app.module.js';
import { UserRole } from './../src/generated/prisma/client.js';
import { recordAtProvider } from './../src/mock-provider/provider-records.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { ReconciliationService } from './../src/reconciliation/reconciliation.service.js';
import { RefundsService } from './../src/refunds/refunds.service.js';
import { TransactionsService } from './../src/transactions/transactions.service.js';
import { deleteLedgerEntries } from './delete-ledger-entries.js';

describe('Reconciliation (e2e)', () => {
  // Long ago, so these reports never include real local payments.
  const day = '2001-02-03';
  const merchantIds: string[] = [];
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let reconciliation: ReconciliationService;
  let merchantId: string;
  let token: string;

  const addMerchant = async (role: UserRole = UserRole.OWNER) => {
    const { id } = await prisma.merchant.create({
      data: { businessName: 'Test Shop' },
    });
    merchantIds.push(id);
    const user = await prisma.user.create({
      data: {
        merchantId: id,
        role,
        name: 'Test User',
        email: `reconciliation-${id}@example.com`,
        passwordHash: 'not-a-real-hash',
      },
    });
    const { accessToken } = await app
      .get(TokenService)
      .issue(user.id, { claims: { tokenVersion: user.tokenVersion } });
    return { id, token: accessToken };
  };
  // Makes a ₦5,000 payment that succeeded at the given time. providerAmount is
  // what the provider says was paid, or null if it has no record.
  const pay = async (
    providerAmount: number | null = 500_000,
    at = `${day}T12:00:00+01:00`,
  ) => {
    const transactions = app.get(TransactionsService);
    const { reference } = await transactions.initialize(merchantId, {
      amount: 500_000,
      customerEmail: 'customer@example.com',
    });
    const { id } = await transactions.verify(merchantId, reference);
    await prisma.$transaction(async (tx) => {
      await transactions.changeStatus(tx, id, 'SUCCESS');
      if (providerAmount !== null) {
        await recordAtProvider(tx, {
          merchantId,
          reference,
          type: 'PAYMENT',
          amount: providerAmount,
        });
      }
    });
    await prisma.transactionStatusChange.updateMany({
      where: { transactionId: id },
      data: { createdAt: new Date(at) },
    });
    return reference;
  };
  const list = (credential = token, query = '') =>
    request(app.getHttpServer())
      .get(`/v1/reconciliation/reports${query}`)
      .set('Authorization', `Bearer ${credential}`);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    reconciliation = app.get(ReconciliationService);
  });

  beforeEach(async () => {
    ({ id: merchantId, token } = await addMerchant());
  });

  afterAll(async () => {
    const where = { merchantId: { in: merchantIds } };
    // The settlement tests can run at the same time and settle these old
    // payments, which would add ledger entries while we are deleting them.
    await prisma.transaction.updateMany({
      where,
      data: { settledAt: new Date() },
    });
    await prisma.reconciliationProblem.deleteMany({ where: { report: where } });
    await prisma.reconciliationReport.deleteMany({ where });
    await prisma.providerRecord.deleteMany({ where });
    await deleteLedgerEntries(prisma, merchantIds);
    await prisma.refund.deleteMany({ where: { transaction: where } });
    await prisma.transactionStatusChange.deleteMany({
      where: { transaction: where },
    });
    await prisma.transaction.deleteMany({ where });
    await prisma.apiKey.deleteMany({ where });
    await prisma.user.deleteMany({ where });
    await prisma.merchant.deleteMany({ where: { id: { in: merchantIds } } });
    await app.close();
  });

  it('matches payments and refunds that every source agrees on', async () => {
    const reference = await pay();
    await pay();
    await app
      .get(RefundsService)
      .create(merchantId, { reference, amount: 200_000 });

    await reconciliation.reconcile(day);

    const { body } = await list().expect(200);
    expect(body).toEqual({
      data: [
        {
          id: expect.any(String),
          date: day,
          matched: 2,
          unmatched: 0,
          amountMismatch: 0,
          problems: [],
          createdAt: expect.any(String),
        },
      ],
      nextCursor: null,
    });
  });

  it('reports missing records and different amounts', async () => {
    await pay();
    const missing = await pay(null);
    const different = await pay(499_000);

    await reconciliation.reconcile(day);

    const { body } = await list().expect(200);
    expect(body.data).toMatchObject([
      { matched: 1, unmatched: 1, amountMismatch: 1 },
    ]);
    expect(body.data[0].problems).toHaveLength(2);
    const noRefunds = {
      ourRefunded: 0,
      providerRefunded: 0,
      ledgerRefunded: 0,
    };
    expect(body.data[0].problems).toEqual(
      expect.arrayContaining([
        {
          reference: missing,
          result: 'UNMATCHED',
          ourPaid: 500_000,
          providerPaid: 0,
          ledgerPaid: 500_000,
          ...noRefunds,
        },
        {
          reference: different,
          result: 'AMOUNT_MISMATCH',
          ourPaid: 500_000,
          providerPaid: 499_000,
          ledgerPaid: 500_000,
          ...noRefunds,
        },
      ]),
    );
  });

  it('reports a payment that only the provider knows about', async () => {
    const { reference } = await app
      .get(TransactionsService)
      .initialize(merchantId, {
        amount: 500_000,
        customerEmail: 'customer@example.com',
      });
    await prisma.providerRecord.create({
      data: {
        merchantId,
        reference,
        type: 'PAYMENT',
        amount: 500_000,
        createdAt: new Date(`${day}T12:00:00+01:00`),
      },
    });

    await reconciliation.reconcile(day);

    const { body } = await list().expect(200);
    expect(body.data[0].problems).toMatchObject([
      { reference, result: 'UNMATCHED', ourPaid: 0, providerPaid: 500_000 },
    ]);
  });

  it('uses the Nigerian day', async () => {
    await pay(500_000, '2001-02-02T22:59:59Z'); // 23:59:59 the day before
    await pay(500_000, '2001-02-02T23:00:00Z'); // midnight
    await pay(500_000, '2001-02-03T22:59:59Z'); // 23:59:59
    await pay(500_000, '2001-02-03T23:00:00Z'); // midnight the day after

    await reconciliation.reconcile(day);

    const { body } = await list().expect(200);
    expect(body.data).toMatchObject([{ date: day, matched: 2 }]);
  });

  it('creates one report per day, even when two runs overlap', async () => {
    await pay(null);

    await Promise.all([
      reconciliation.reconcile(day),
      reconciliation.reconcile(day),
    ]);
    await reconciliation.reconcile(day);

    const { body } = await list().expect(200);
    expect(body.data).toHaveLength(1);
    expect(body.data[0].problems).toHaveLength(1);
  });

  it('lists reports in pages, newest first', async () => {
    await pay(500_000, '2001-02-04T12:00:00+01:00');
    await pay();
    await reconciliation.reconcile(day);
    await reconciliation.reconcile('2001-02-04');

    const first = await list(token, '?limit=1').expect(200);
    expect(first.body.data).toMatchObject([{ date: '2001-02-04' }]);

    const { nextCursor } = first.body;
    const second = await list(token, `?limit=1&cursor=${nextCursor}`);
    expect(second.body.data).toMatchObject([{ date: day }]);
    expect(second.body.nextCursor).toBeNull();
  });

  it("hides one merchant's reports from another", async () => {
    await pay();
    await reconciliation.reconcile(day);
    const other = await addMerchant();

    const { body } = await list(other.token).expect(200);
    expect(body.data).toEqual([]);
  });

  it.each([
    [UserRole.ADMIN, 200],
    [UserRole.DEVELOPER, 403],
    [UserRole.VIEWER, 403],
  ])('answers a %s with %i', async (role, status) => {
    const member = await addMerchant(role);
    await list(member.token).expect(status);
  });

  it('refuses API keys and logged-out callers', async () => {
    const { secretKey } = await app
      .get(ApiKeysService)
      .create(merchantId, 'Test key');

    await list(secretKey).expect(401);
    await request(app.getHttpServer())
      .get('/v1/reconciliation/reports')
      .expect(401);
  });
});
