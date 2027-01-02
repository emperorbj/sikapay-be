import { randomUUID } from 'node:crypto';
import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { hours } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { ApiKeysService } from './../src/api-keys/api-keys.service.js';
import { AppModule } from './../src/app.module.js';
import { UserRole } from './../src/generated/prisma/client.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { TransactionsService } from './../src/transactions/transactions.service.js';
import { SettlementService } from './../src/wallet/settlement.service.js';
import { WalletService } from './../src/wallet/wallet.service.js';
import { deleteLedgerEntries } from './delete-ledger-entries.js';

describe('Refunds (e2e)', () => {
  const merchantIds: string[] = [];
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let merchantId: string;
  let secretKey: string;

  const addMerchant = async () => {
    const { id } = await prisma.merchant.create({
      data: { businessName: 'Test Shop' },
    });
    merchantIds.push(id);
    const key = await app.get(ApiKeysService).create(id, 'Test key');
    return { id, secretKey: key.secretKey };
  };
  // Makes a ₦5,000 payment. The fee is ₦175, so the merchant receives ₦4,825.
  const pay = async () => {
    const transactions = app.get(TransactionsService);
    const { reference } = await transactions.initialize(merchantId, {
      amount: 500_000,
      customerEmail: 'customer@example.com',
    });
    const { id } = await transactions.verify(merchantId, reference);
    await prisma.$transaction((tx) =>
      transactions.changeStatus(tx, id, 'SUCCESS'),
    );
    return { id, reference };
  };
  // Settles one payment, as if it succeeded 25 hours ago.
  const settle = async (transactionId: string) => {
    await prisma.transactionStatusChange.updateMany({
      where: { transactionId, to: 'SUCCESS' },
      data: { createdAt: new Date(Date.now() - hours(25)) },
    });
    await app.get(SettlementService).settleDuePayments();
  };
  const refund = (
    body: object,
    { credential = secretKey, key = randomUUID() as string } = {},
  ) =>
    request(app.getHttpServer())
      .post('/v1/refunds')
      .set('Authorization', `Bearer ${credential}`)
      .set('Idempotency-Key', key)
      .send(body);
  const balances = async () => {
    const wallet = await app.get(WalletService).getBalances(merchantId);
    return [wallet.pendingBalance, wallet.availableBalance];
  };
  const verify = (reference: string) =>
    app.get(TransactionsService).verify(merchantId, reference);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    ({ id: merchantId, secretKey } = await addMerchant());
  });

  afterAll(async () => {
    const where = { merchantId: { in: merchantIds } };
    await deleteLedgerEntries(prisma, merchantIds);
    await prisma.providerRecord.deleteMany({ where });
    await prisma.idempotencyKey.deleteMany({
      where: { OR: merchantIds.map((id) => ({ key: { startsWith: id } })) },
    });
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

  it('refunds part of a payment, then the rest', async () => {
    const { id, reference } = await pay();
    await pay();

    const first = await refund({ reference, amount: 200_000 }).expect(201);
    expect(first.body).toEqual({
      id: expect.any(String),
      reference,
      amount: 200_000,
      currency: 'NGN',
      createdAt: expect.any(String),
    });
    expect(await verify(reference)).toMatchObject({
      status: 'PARTIALLY_REFUNDED',
      refundedAmount: 200_000,
    });
    expect(await balances()).toEqual([765_000, 0]);

    const rest = await refund({ reference }).expect(201);
    expect(rest.body.amount).toBe(300_000);
    expect(await verify(reference)).toMatchObject({
      status: 'REFUNDED',
      refundedAmount: 500_000,
    });
    expect(await balances()).toEqual([465_000, 0]);

    const entries = await prisma.ledgerEntry.findMany({
      where: { transactionId: id },
      select: { account: true, direction: true, amount: true },
      orderBy: { id: 'asc' },
      skip: 3, // the payment itself
    });
    expect(entries).toEqual([
      { account: 'MERCHANT_PENDING', direction: 'DEBIT', amount: 200_000 },
      { account: 'PROVIDER_CLEARING', direction: 'CREDIT', amount: 200_000 },
      { account: 'MERCHANT_PENDING', direction: 'DEBIT', amount: 300_000 },
      { account: 'PROVIDER_CLEARING', direction: 'CREDIT', amount: 300_000 },
    ]);
  });

  it('refuses to refund more than is left', async () => {
    const { reference } = await pay();
    await pay();
    await refund({ reference, amount: 200_000 }).expect(201);

    const response = await refund({ reference, amount: 300_001 }).expect(409);
    expect(response.body.message).toContain('Only 300000 kobo');

    await refund({ reference }).expect(201);
    await refund({ reference }).expect(409);
    expect(await balances()).toEqual([465_000, 0]);
  });

  it('refuses a payment that did not succeed', async () => {
    const { reference } = await app
      .get(TransactionsService)
      .initialize(merchantId, {
        amount: 500_000,
        customerEmail: 'customer@example.com',
      });

    await refund({ reference }).expect(409);
  });

  it('refuses a refund that the balance cannot cover', async () => {
    const { reference } = await pay();

    const response = await refund({ reference }).expect(409);
    expect(response.body.message).toContain('pending balance is too low');

    expect(await verify(reference)).toMatchObject({
      status: 'SUCCESS',
      refundedAmount: 0,
    });
    expect(await balances()).toEqual([482_500, 0]);
  });

  it('takes the refund of a settled payment from the available balance', async () => {
    const { id, reference } = await pay();
    await pay();
    await settle(id);

    await refund({ reference, amount: 100_000 }).expect(201);
    expect(await balances()).toEqual([482_500, 382_500]);

    const response = await refund({ reference }).expect(409);
    expect(response.body.message).toContain('available balance is too low');
  });

  it('settles only what is left of a refunded payment', async () => {
    const partly = await pay();
    const fully = await pay();
    await refund({ reference: partly.reference, amount: 100_000 }).expect(201);
    await refund({ reference: fully.reference }).expect(201);
    expect(await balances()).toEqual([365_000, 0]);

    await settle(partly.id);
    expect(await balances()).toEqual([-17_500, 382_500]);

    // Nothing is left but the ₦175 fee, which the merchant still pays.
    await settle(fully.id);
    expect(await balances()).toEqual([0, 365_000]);
  });

  it('refunds once when the same request is sent 50 times at once', async () => {
    const { reference } = await pay();
    const key = randomUUID();

    const responses = await Promise.all(
      Array.from({ length: 50 }, () =>
        refund({ reference, amount: 100_000 }, { key }),
      ),
    );

    const statuses = responses.map(({ status }) => status);
    expect(statuses).toContain(201);
    expect(statuses.every((status) => [201, 409].includes(status))).toBe(true);
    expect(await balances()).toEqual([382_500, 0]);
  });

  it('never refunds too much when different requests arrive at once', async () => {
    const { reference } = await pay();
    await pay();

    const responses = await Promise.all(
      Array.from({ length: 10 }, () => refund({ reference, amount: 200_000 })),
    );

    const refunded = responses.filter(({ status }) => status === 201);
    expect(refunded).toHaveLength(2);
    expect(responses.filter(({ status }) => status === 409)).toHaveLength(8);
    expect((await verify(reference)).refundedAmount).toBe(400_000);
  });

  it('never overspends the balance across different payments', async () => {
    const payments = [await pay(), await pay(), await pay()];

    // Three full refunds cost ₦15,000, but the balance is ₦14,475.
    const responses = await Promise.all(
      payments.map(({ reference }) => refund({ reference })),
    );

    expect(responses.filter(({ status }) => status === 201)).toHaveLength(2);
    expect(await balances()).toEqual([447_500, 0]);
  });

  it("hides one merchant's payment from another", async () => {
    const { reference } = await pay();
    const other = await addMerchant();

    await refund({ reference }, { credential: other.secretKey }).expect(404);
  });

  it.each([
    [UserRole.OWNER, 201],
    [UserRole.ADMIN, 201],
    [UserRole.DEVELOPER, 403],
    [UserRole.VIEWER, 403],
  ])('answers a logged-in %s with %i', async (role, status) => {
    const { reference } = await pay();
    const user = await prisma.user.create({
      data: {
        merchantId,
        role,
        name: 'Test User',
        email: `refunds-${merchantId}@example.com`,
        passwordHash: 'not-a-real-hash',
      },
    });
    const { accessToken } = await app
      .get(TokenService)
      .issue(user.id, { claims: { tokenVersion: user.tokenVersion } });

    await refund(
      { reference, amount: 100 },
      { credential: accessToken },
    ).expect(status);
  });

  it.each([
    ['a zero amount', { amount: 0 }],
    ['a fraction of a kobo', { amount: 10.5 }],
    ['a missing reference', { reference: undefined }],
  ])('refuses %s', async (_, change) => {
    await refund({ reference: 'txn_test', ...change }).expect(400);
  });

  it('needs an Idempotency-Key and a login', async () => {
    const { reference } = await pay();
    const server = app.getHttpServer();

    await request(server)
      .post('/v1/refunds')
      .set('Authorization', `Bearer ${secretKey}`)
      .send({ reference })
      .expect(400);
    await request(server).post('/v1/refunds').send({ reference }).expect(401);
  });
});
