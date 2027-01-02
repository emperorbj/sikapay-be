import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { TransactionsService } from './../src/transactions/transactions.service.js';
import { deleteLedgerEntries } from './delete-ledger-entries.js';

// Runs before the imports, because AppModule reads the setting when it loads.
vi.hoisted(() => {
  process.env.MOCK_PROVIDER_ENABLED = 'true';
});

describe('Mock provider (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let transactions: TransactionsService;
  let merchantId: string;
  let reference: string;

  const url = () => `/v1/mock-provider/payments/${reference}`;
  const show = () => request(app.getHttpServer()).get(url());
  const complete = (body: object) =>
    request(app.getHttpServer()).post(`${url()}/complete`).send(body);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    transactions = app.get(TransactionsService);
    const merchant = await prisma.merchant.create({
      data: { businessName: 'Test Shop' },
    });
    merchantId = merchant.id;
  });

  beforeEach(async () => {
    const started = await transactions.initialize(merchantId, {
      amount: 50_000,
      customerEmail: 'customer@example.com',
      metadata: { orderId: 'ORDER-1001' },
    });
    reference = started.reference;
  });

  afterAll(async () => {
    await deleteLedgerEntries(prisma, [merchantId]);
    await prisma.providerRecord.deleteMany({ where: { merchantId } });
    await prisma.transactionStatusChange.deleteMany({
      where: { transaction: { merchantId } },
    });
    await prisma.transaction.deleteMany({ where: { merchantId } });
    await prisma.merchant.delete({ where: { id: merchantId } });
    await app.close();
  });

  it('shows the customer only what they need', async () => {
    const response = await show().expect(200);

    expect(response.body).toEqual({
      reference,
      businessName: 'Test Shop',
      amount: 50_000,
      currency: 'NGN',
      status: 'PENDING',
    });
  });

  it.each(['SUCCESS', 'FAILED', 'ABANDONED'])(
    'completes a payment as %s',
    async (outcome) => {
      const response = await complete({ outcome }).expect(200);

      expect(response.body.status).toBe(outcome);
      const verified = await transactions.verify(merchantId, reference);
      expect(verified.status).toBe(outcome);
      expect(verified.statusChanges).toHaveLength(1);
    },
  );

  it('accepts only one outcome', async () => {
    const responses = await Promise.all([
      complete({ outcome: 'SUCCESS' }),
      complete({ outcome: 'FAILED' }),
    ]);

    expect(
      responses.map((response) => response.status).sort((a, b) => a - b),
    ).toEqual([200, 409]);
    await complete({ outcome: 'SUCCESS' }).expect(409);
  });

  it('rejects other outcomes and unknown references', async () => {
    await complete({ outcome: 'REFUNDED' }).expect(400);
    await complete({}).expect(400);
    await complete({ outcome: 'SUCCESS', amount: 1 }).expect(400);
    await show().expect(200, /PENDING/);

    reference = 'txn_unknown';
    await show().expect(404);
    await complete({ outcome: 'SUCCESS' }).expect(404);
  });
});
