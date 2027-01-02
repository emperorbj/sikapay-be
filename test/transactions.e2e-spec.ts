import { randomUUID } from 'node:crypto';
import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { ApiKeysService } from './../src/api-keys/api-keys.service.js';
import { AppModule } from './../src/app.module.js';
import { TransactionStatus } from './../src/generated/prisma/client.js';
import { postEntries } from './../src/ledger/ledger.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { TransactionsService } from './../src/transactions/transactions.service.js';
import { deleteLedgerEntries } from './delete-ledger-entries.js';

describe('Transactions (e2e)', () => {
  const payment = { amount: 50_000, customerEmail: 'customer@example.com' };
  const merchantIds: string[] = [];
  let app: INestApplication<App>;
  let prisma: PrismaService;

  // Each test uses its own merchant, so lists contain only its payments.
  const addMerchant = async () => {
    const { id } = await prisma.merchant.create({
      data: { businessName: 'Test Shop' },
    });
    merchantIds.push(id);
    const { secretKey } = await app.get(ApiKeysService).create(id, 'Test key');
    return { id, secretKey };
  };

  const initialize = (credential: string, body: object = payment) =>
    request(app.getHttpServer())
      .post('/v1/transactions/initialize')
      .set('Authorization', `Bearer ${credential}`)
      .set('Idempotency-Key', randomUUID())
      .send(body);
  const get = (credential: string, path = '') =>
    request(app.getHttpServer())
      .get(`/v1/transactions${path}`)
      .set('Authorization', `Bearer ${credential}`);

  const changeStatus = (id: string, to: TransactionStatus) =>
    prisma.$transaction((tx) =>
      app.get(TransactionsService).changeStatus(tx, id, to),
    );

  const ledgerOf = (transactionId: string) =>
    prisma.ledgerEntry.findMany({
      where: { transactionId },
      orderBy: { id: 'asc' },
    });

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
    await prisma.idempotencyKey.deleteMany({
      where: { OR: merchantIds.map((id) => ({ key: { startsWith: id } })) },
    });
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

  it('starts a payment and verifies it', async () => {
    const { secretKey } = await addMerchant();
    const metadata = { orderId: 'ORDER-1001', items: [{ sku: 'A', qty: 2 }] };

    const started = await initialize(secretKey, {
      ...payment,
      metadata,
    }).expect(201);

    const { reference, checkoutUrl } = started.body;
    expect(reference).toMatch(/^txn_[0-9a-f]{24}$/);
    expect(new URL(checkoutUrl).pathname).toBe(`/checkout/${reference}`);
    const verified = await get(secretKey, `/verify/${reference}`).expect(200);
    expect(verified.body).toEqual({
      id: expect.any(String),
      reference,
      ...payment,
      fee: null,
      refundedAmount: 0,
      currency: 'NGN',
      status: 'PENDING',
      metadata,
      statusChanges: [],
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
  });

  it.each([
    ['a decimal amount', { amount: 50_000.5 }],
    ['an amount sent as text', { amount: '50000' }],
    ['a negative amount', { amount: -50_000 }],
    ['an amount below the minimum', { amount: 19_999 }],
    ['an amount above the maximum', { amount: 1_000_000_001 }],
    ['an invalid customer email', { customerEmail: 'not-an-email' }],
    ['a status set by the caller', { status: 'SUCCESS' }],
  ])('rejects %s', async (_case, change) => {
    const { secretKey } = await addMerchant();

    await initialize(secretKey, { ...payment, ...change }).expect(400);

    const list = await get(secretKey).expect(200);
    expect(list.body.data).toEqual([]);
  });

  it('lets dashboard users view payments but not start them', async () => {
    const { id: merchantId, secretKey } = await addMerchant();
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
    const { body } = await initialize(secretKey).expect(201);

    await initialize(accessToken).expect(401);

    const list = await get(accessToken).expect(200);
    expect(list.body.data).toHaveLength(1);
    await get(accessToken, `/verify/${body.reference}`).expect(200);
  });

  it("hides one merchant's payments from another", async () => {
    const merchantA = await addMerchant();
    const merchantB = await addMerchant();
    const { body } = await initialize(merchantA.secretKey).expect(201);

    await get(merchantB.secretKey, `/verify/${body.reference}`).expect(404);
    const list = await get(merchantB.secretKey).expect(200);
    expect(list.body).toEqual({ data: [], nextCursor: null });
  });

  it('lists payments newest first, in pages', async () => {
    const { secretKey } = await addMerchant();
    const references: string[] = [];
    for (let count = 0; count < 3; count++) {
      const { body } = await initialize(secretKey).expect(201);
      references.unshift(body.reference);
    }

    const first = await get(secretKey, '?limit=2').expect(200);
    const second = await get(
      secretKey,
      `?limit=2&cursor=${first.body.nextCursor}`,
    ).expect(200);

    const pages = [...first.body.data, ...second.body.data];
    expect(first.body.data).toHaveLength(2);
    expect(pages.map(({ reference }) => reference)).toEqual(references);
    expect(second.body.nextCursor).toBeNull();
  });

  it('filters by status and rejects invalid filters', async () => {
    const { secretKey } = await addMerchant();
    await initialize(secretKey).expect(201);

    const pending = await get(secretKey, '?status=PENDING').expect(200);
    const success = await get(secretKey, '?status=SUCCESS').expect(200);

    expect(pending.body.data).toHaveLength(1);
    expect(success.body.data).toEqual([]);
    await get(secretKey, '?status=UNKNOWN').expect(400);
    await get(secretKey, '?limit=101').expect(400);
    await get(secretKey, '?cursor=abc').expect(400);
  });

  it('records each status change and refuses illegal ones', async () => {
    const { secretKey } = await addMerchant();
    const { body } = await initialize(secretKey).expect(201);
    const path = `/verify/${body.reference}`;
    const { id } = (await get(secretKey, path).expect(200)).body;

    await changeStatus(id, 'SUCCESS');
    await expect(changeStatus(id, 'FAILED')).rejects.toThrow(
      'A SUCCESS payment cannot become FAILED',
    );
    await changeStatus(id, 'REFUNDED');

    const verified = await get(secretKey, path).expect(200);
    expect(verified.body.status).toBe('REFUNDED');
    expect(verified.body.statusChanges).toEqual([
      { from: 'PENDING', to: 'SUCCESS', createdAt: expect.any(String) },
      { from: 'SUCCESS', to: 'REFUNDED', createdAt: expect.any(String) },
    ]);
  });

  it('lets only one of several simultaneous changes win', async () => {
    const { secretKey } = await addMerchant();
    const { body } = await initialize(secretKey).expect(201);
    const path = `/verify/${body.reference}`;
    const { id } = (await get(secretKey, path).expect(200)).body;

    const results = await Promise.allSettled([
      changeStatus(id, 'SUCCESS'),
      changeStatus(id, 'FAILED'),
      changeStatus(id, 'ABANDONED'),
    ]);

    const wins = results.filter(({ status }) => status === 'fulfilled');
    expect(wins).toHaveLength(1);
    const verified = await get(secretKey, path).expect(200);
    expect(verified.body.statusChanges).toHaveLength(1);
    expect(verified.body.statusChanges[0].to).toBe(verified.body.status);
  });

  it('keeps the old status if the surrounding work fails', async () => {
    const { secretKey } = await addMerchant();
    const { body } = await initialize(secretKey).expect(201);
    const path = `/verify/${body.reference}`;
    const { id } = (await get(secretKey, path).expect(200)).body;

    const work = prisma.$transaction(async (tx) => {
      await app.get(TransactionsService).changeStatus(tx, id, 'SUCCESS');
      throw new Error('Later step failed');
    });
    await expect(work).rejects.toThrow('Later step failed');

    const verified = await get(secretKey, path).expect(200);
    expect(verified.body).toMatchObject({
      status: 'PENDING',
      statusChanges: [],
      fee: null,
    });
    expect(await ledgerOf(id)).toEqual([]);
  });

  it('records the fee and a balanced ledger when a payment succeeds', async () => {
    const { id: merchantId, secretKey } = await addMerchant();
    const body = { ...payment, amount: 500_000 };
    const { reference } = (await initialize(secretKey, body).expect(201)).body;
    const path = `/verify/${reference}`;
    const { id } = (await get(secretKey, path).expect(200)).body;

    await changeStatus(id, 'SUCCESS');

    const verified = await get(secretKey, path).expect(200);
    expect(verified.body).toMatchObject({ amount: 500_000, fee: 17_500 });
    const entry = { transactionId: id, merchantId };
    expect(await ledgerOf(id)).toMatchObject([
      {
        ...entry,
        account: 'PROVIDER_CLEARING',
        direction: 'DEBIT',
        amount: 500_000,
      },
      {
        ...entry,
        account: 'MERCHANT_PENDING',
        direction: 'CREDIT',
        amount: 482_500,
      },
      {
        ...entry,
        account: 'PLATFORM_FEES',
        direction: 'CREDIT',
        amount: 17_500,
      },
    ]);
  });

  it.each(['FAILED', 'ABANDONED'] as const)(
    'records no fee or ledger entries for a payment that is %s',
    async (status) => {
      const { secretKey } = await addMerchant();
      const { reference } = (await initialize(secretKey).expect(201)).body;
      const path = `/verify/${reference}`;
      const { id } = (await get(secretKey, path).expect(200)).body;

      await changeStatus(id, status);

      const verified = await get(secretKey, path).expect(200);
      expect(verified.body.fee).toBeNull();
      expect(await ledgerOf(id)).toEqual([]);
    },
  );

  it('refuses unbalanced entries and any change to the ledger', async () => {
    const { id: merchantId, secretKey } = await addMerchant();
    const { reference } = (await initialize(secretKey).expect(201)).body;
    const path = `/verify/${reference}`;
    const { id } = (await get(secretKey, path).expect(200)).body;
    await changeStatus(id, 'SUCCESS');
    const before = await ledgerOf(id);
    const where = { transactionId: id };

    await expect(
      prisma.$transaction((tx) =>
        postEntries(tx, { transactionId: id, merchantId }, [
          { account: 'PROVIDER_CLEARING', direction: 'DEBIT', amount: 100 },
          { account: 'PLATFORM_FEES', direction: 'CREDIT', amount: 99 },
        ]),
      ),
    ).rejects.toThrow('must balance');
    await expect(
      prisma.ledgerEntry.updateMany({ where, data: { amount: 1 } }),
    ).rejects.toThrow('cannot be changed');
    await expect(prisma.ledgerEntry.deleteMany({ where })).rejects.toThrow(
      'cannot be changed',
    );

    expect(before).toHaveLength(3);
    expect(await ledgerOf(id)).toEqual(before);
  });
});
