import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { ApiKeysService } from './../src/api-keys/api-keys.service.js';
import { AppModule } from './../src/app.module.js';
import { postEntries } from './../src/ledger/ledger.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { TransactionsService } from './../src/transactions/transactions.service.js';
import { deleteLedgerEntries } from './delete-ledger-entries.js';

describe('Wallet (e2e)', () => {
  const merchantIds: string[] = [];
  let app: INestApplication<App>;
  let prisma: PrismaService;

  // Each test uses its own merchant, so balances contain only its payments.
  const addMerchant = async () => {
    const { id } = await prisma.merchant.create({
      data: { businessName: 'Test Shop' },
    });
    merchantIds.push(id);
    const { secretKey } = await app.get(ApiKeysService).create(id, 'Test key');
    return { id, secretKey };
  };
  const pay = async (merchantId: string, amount: number) => {
    const transactions = app.get(TransactionsService);
    const { reference } = await transactions.initialize(merchantId, {
      amount,
      customerEmail: 'customer@example.com',
    });
    const { id } = await transactions.verify(merchantId, reference);
    await prisma.$transaction((tx) =>
      transactions.changeStatus(tx, id, 'SUCCESS'),
    );
    return { id, reference };
  };
  const get = (credential: string, path = '') =>
    request(app.getHttpServer())
      .get(`/v1/wallet${path}`)
      .set('Authorization', `Bearer ${credential}`);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    const where = { merchantId: { in: merchantIds } };
    await deleteLedgerEntries(prisma, merchantIds);
    await prisma.transactionStatusChange.deleteMany({
      where: { transaction: where },
    });
    await prisma.transaction.deleteMany({ where });
    await prisma.apiKey.deleteMany({ where });
    await prisma.user.deleteMany({ where });
    await prisma.merchant.deleteMany({ where: { id: { in: merchantIds } } });
    await app.close();
  });

  it('starts empty', async () => {
    const { secretKey } = await addMerchant();

    const wallet = await get(secretKey).expect(200);
    const ledger = await get(secretKey, '/ledger').expect(200);

    expect(wallet.body).toEqual({
      currency: 'NGN',
      pendingBalance: 0,
      availableBalance: 0,
    });
    expect(ledger.body).toEqual({ data: [], nextCursor: null });
  });

  it('adds up payments after fees and shows only wallet entries', async () => {
    const { id, secretKey } = await addMerchant();
    const first = await pay(id, 500_000);
    const second = await pay(id, 50_000);

    const wallet = await get(secretKey).expect(200);
    const ledger = await get(secretKey, '/ledger').expect(200);

    expect(wallet.body.pendingBalance).toBe(482_500 + 39_250);
    const entry = {
      id: expect.any(String),
      account: 'MERCHANT_PENDING',
      direction: 'CREDIT',
      createdAt: expect.any(String),
    };
    expect(ledger.body.data).toEqual([
      { ...entry, reference: second.reference, amount: 39_250 },
      { ...entry, reference: first.reference, amount: 482_500 },
    ]);
  });

  it('subtracts debits and keeps the two balances apart', async () => {
    const { id, secretKey } = await addMerchant();
    const payment = await pay(id, 500_000);

    await prisma.$transaction((tx) =>
      postEntries(tx, { transactionId: payment.id, merchantId: id }, [
        { account: 'MERCHANT_PENDING', direction: 'DEBIT', amount: 82_500 },
        { account: 'MERCHANT_AVAILABLE', direction: 'CREDIT', amount: 82_500 },
      ]),
    );

    const wallet = await get(secretKey).expect(200);
    expect(wallet.body).toMatchObject({
      pendingBalance: 400_000,
      availableBalance: 82_500,
    });
  });

  it('adds up totals larger than a database integer', async () => {
    const { id, secretKey } = await addMerchant();
    for (let count = 0; count < 3; count++) await pay(id, 1_000_000_000);

    const wallet = await get(secretKey).expect(200);

    expect(wallet.body.pendingBalance).toBe(2_999_400_000);
  });

  it('lists entries in pages', async () => {
    const { id, secretKey } = await addMerchant();
    const references: string[] = [];
    for (let count = 0; count < 3; count++) {
      references.unshift((await pay(id, 50_000)).reference);
    }

    const first = await get(secretKey, '/ledger?limit=2').expect(200);
    const second = await get(
      secretKey,
      `/ledger?limit=2&cursor=${first.body.nextCursor}`,
    ).expect(200);

    const entries = [...first.body.data, ...second.body.data];
    expect(first.body.data).toHaveLength(2);
    expect(entries.map(({ reference }) => reference)).toEqual(references);
    expect(second.body.nextCursor).toBeNull();
    await get(secretKey, '/ledger?limit=101').expect(400);
  });

  it("hides one merchant's wallet from another", async () => {
    const merchantA = await addMerchant();
    const merchantB = await addMerchant();
    await pay(merchantA.id, 500_000);

    const wallet = await get(merchantB.secretKey).expect(200);
    const ledger = await get(merchantB.secretKey, '/ledger').expect(200);

    expect(wallet.body.pendingBalance).toBe(0);
    expect(ledger.body.data).toEqual([]);
  });

  it('lets a viewer see the wallet, but not a logged-out caller', async () => {
    const { id: merchantId } = await addMerchant();
    const user = await prisma.user.create({
      data: {
        merchantId,
        role: 'VIEWER',
        name: 'Test User',
        email: `viewer-${merchantId}@example.com`,
        passwordHash: 'not-a-real-hash',
      },
    });
    const { accessToken } = await app
      .get(TokenService)
      .issue(user.id, { claims: { tokenVersion: user.tokenVersion } });

    await get(accessToken).expect(200);
    await get(accessToken, '/ledger').expect(200);
    await request(app.getHttpServer()).get('/v1/wallet').expect(401);
    await request(app.getHttpServer()).get('/v1/wallet/ledger').expect(401);
  });
});
