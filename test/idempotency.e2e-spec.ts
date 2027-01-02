import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { idempotencyStoreContract } from '@nestjs/idempotency/testing';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { ApiKeysService } from './../src/api-keys/api-keys.service.js';
import { AppModule } from './../src/app.module.js';
import { PrismaIdempotencyStore } from './../src/idempotency/prisma-idempotency.store.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

describe('Idempotency (e2e)', () => {
  const payment = { amount: 50_000, customerEmail: 'customer@example.com' };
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
  const initialize = (
    key: string,
    body: object = payment,
    secret = secretKey,
  ) =>
    request(app.getHttpServer())
      .post('/v1/transactions/initialize')
      .set('Authorization', `Bearer ${secret}`)
      .set('Idempotency-Key', key)
      .send(body);
  const countPayments = () =>
    prisma.transaction.count({ where: { merchantId } });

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
    await prisma.idempotencyKey.deleteMany({
      where: { OR: merchantIds.map((id) => ({ key: { startsWith: id } })) },
    });
    await prisma.transaction.deleteMany({ where });
    await prisma.apiKey.deleteMany({ where });
    await prisma.merchant.deleteMany({ where: { id: { in: merchantIds } } });
    await app.close();
  });

  it('returns the original response to a repeated request', async () => {
    const key = randomUUID();
    const first = await initialize(key).expect(201);

    const repeat = await initialize(key)
      .expect(201)
      .expect('Idempotent-Replayed', 'true');

    expect(repeat.body).toEqual(first.body);
    expect(await countPayments()).toBe(1);
  });

  it('refuses the same key with different details', async () => {
    const key = randomUUID();
    await initialize(key).expect(201);

    const response = await initialize(key, { ...payment, amount: 60_000 });

    expect(response.status).toBe(422);
    expect(response.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(await countPayments()).toBe(1);
  });

  it('creates one payment from 50 simultaneous requests', async () => {
    const key = randomUUID();

    const responses = await Promise.all(
      Array.from({ length: 50 }, () => initialize(key)),
    );

    const created = responses.filter(({ status }) => status === 201);
    const refused = responses.filter(({ status }) => status === 409);
    expect(created.length).toBeGreaterThan(0);
    expect(created.length + refused.length).toBe(50);
    expect(new Set(created.map(({ body }) => body.reference)).size).toBe(1);
    expect(await countPayments()).toBe(1);
  });

  it('requires a key', async () => {
    const response = await request(app.getHttpServer())
      .post('/v1/transactions/initialize')
      .set('Authorization', `Bearer ${secretKey}`)
      .send(payment)
      .expect(400);

    expect(response.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    expect(await countPayments()).toBe(0);
  });

  it('lets two merchants use the same key', async () => {
    const key = randomUUID();
    const other = await addMerchant();
    const mine = await initialize(key).expect(201);

    const theirs = await initialize(key, payment, other.secretKey).expect(201);

    expect(theirs.body.reference).not.toBe(mine.body.reference);
  });

  it('lets a rejected request be corrected with the same key', async () => {
    const key = randomUUID();
    await initialize(key, { ...payment, amount: 1 }).expect(400);

    await initialize(key).expect(201);

    expect(await countPayments()).toBe(1);
  });

  it('deletes only expired keys', async () => {
    const live = randomUUID();
    const expired = randomUUID();
    await initialize(live).expect(201);
    await initialize(expired).expect(201);
    await prisma.idempotencyKey.updateMany({
      where: { key: `${merchantId}:${expired}` },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    await app.get(PrismaIdempotencyStore).deleteExpired();

    const left = await prisma.idempotencyKey.findMany({
      where: { key: { startsWith: merchantId } },
    });
    expect(left.map(({ key }) => key)).toEqual([`${merchantId}:${live}`]);
  });

  // The package's own checks for a store, including expiry and races.
  describe('PrismaIdempotencyStore', () => {
    const usedKeys = new Set<string>();

    beforeAll(() => {
      const store = app.get(PrismaIdempotencyStore);
      const acquire = store.acquire.bind(store);
      vi.spyOn(store, 'acquire').mockImplementation((key, ...rest) => {
        usedKeys.add(key);
        return acquire(key, ...rest);
      });
    });
    beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }));
    afterEach(() => void vi.useRealTimers());
    afterAll(async () => {
      await prisma.idempotencyKey.deleteMany({
        where: { key: { in: [...usedKeys] } },
      });
    });

    const checks = idempotencyStoreContract(
      () => app.get(PrismaIdempotencyStore),
      {
        advanceTime: (ms) => vi.setSystemTime(Date.now() + ms),
        concurrent: true,
      },
    );
    it.each(checks)('$name', ({ run }) => run());
  });
});
