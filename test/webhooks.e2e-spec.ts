import { randomUUID } from 'node:crypto';
import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { OutboxRelay } from '@nestjs/outbox';
import { Test } from '@nestjs/testing';
import {
  InMemoryWebhookTransport,
  WebhookTransport,
  WebhookWorker,
} from '@nestjs/webhooks';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { ApiKeysService } from './../src/api-keys/api-keys.service.js';
import { AppModule } from './../src/app.module.js';
import { UserRole } from './../src/generated/prisma/client.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { RefundsService } from './../src/refunds/refunds.service.js';
import { TransactionsService } from './../src/transactions/transactions.service.js';
import { WebhookDeliveriesService } from './../src/webhooks/webhook-deliveries.service.js';
import { WebhookEndpointsService } from './../src/webhooks/webhook-endpoints.service.js';
import { deleteLedgerEntries } from './delete-ledger-entries.js';

describe('Webhooks (e2e)', () => {
  const url = 'https://shop.example.com/webhooks';
  const path = '/v1/webhooks/endpoints';
  const merchantIds: string[] = [];
  const transport = new InMemoryWebhookTransport(); // records, never sends
  let app: INestApplication<App>;
  let prisma: PrismaService;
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
        email: `webhooks-${id}@example.com`,
        passwordHash: 'not-a-real-hash',
      },
    });
    const { accessToken } = await app
      .get(TokenService)
      .issue(user.id, { claims: { tokenVersion: user.tokenVersion } });
    return { id, token: accessToken };
  };
  const call = (
    method: 'get' | 'post' | 'patch' | 'delete',
    suffix = '',
    credential = token,
  ) =>
    request(app.getHttpServer())
      [method](`${path}${suffix}`)
      .set('Authorization', `Bearer ${credential}`);
  const log = (method: 'get' | 'post', suffix = '', credential = token) =>
    request(app.getHttpServer())
      [method](`/v1/webhooks/deliveries${suffix}`)
      .set('Authorization', `Bearer ${credential}`);
  const register = () =>
    app.get(WebhookEndpointsService).create(merchantId, url);
  const startPayment = async () => {
    const transactions = app.get(TransactionsService);
    const { reference } = await transactions.initialize(merchantId, {
      amount: 500_000,
      customerEmail: 'customer@example.com',
      metadata: { orderId: 'ORDER-1001' },
    });
    const { id } = await transactions.verify(merchantId, reference);
    return { id, reference };
  };
  const finish = (id: string, status: 'SUCCESS' | 'FAILED' | 'ABANDONED') =>
    prisma.$transaction((tx) =>
      app.get(TransactionsService).changeStatus(tx, id, status),
    );
  // Hands over every saved event, then makes one sending attempt.
  const deliver = async () => {
    const relay = app.get(OutboxRelay);
    while ((await relay.runOnce()).claimed > 0);
    return app.get(WebhookWorker).runOnce();
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(WebhookTransport)
      .useValue(transport)
      .compile();
    app = moduleRef.createNestApplication();
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    transport.clear();
    transport.respondWith(200);
    ({ id: merchantId, token } = await addMerchant());
  });

  afterAll(async () => {
    const where = { merchantId: { in: merchantIds } };
    await prisma.$executeRaw`DELETE FROM test_webhooks.deliveries WHERE tenant = ANY(${merchantIds})`;
    await prisma.$executeRaw`DELETE FROM test_webhooks.messages WHERE tenant = ANY(${merchantIds})`;
    await prisma.$executeRaw`DELETE FROM test_webhooks.endpoints WHERE tenant = ANY(${merchantIds})`;
    await deleteLedgerEntries(prisma, merchantIds);
    await prisma.providerRecord.deleteMany({ where });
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

  it('shows the secret once and stores it encrypted', async () => {
    const created = await call('post').send({ url }).expect(201);
    const { secret, ...endpoint } = created.body;
    expect(secret).toMatch(/^whsec_/);

    const list = await call('get').expect(200);
    expect(list.body).toEqual([endpoint]);

    const [row] = await prisma.$queryRaw<{ secrets: string }[]>`
      SELECT secrets::text FROM test_webhooks.endpoints WHERE tenant = ${merchantId}`;
    expect(row.secrets).not.toContain(secret.replace('whsec_', ''));
  });

  it('allows one URL, even when two requests arrive at once', async () => {
    const responses = await Promise.all([
      call('post').send({ url }),
      call('post').send({ url }),
    ]);

    const statuses = responses.map(({ status }) => status);
    expect(statuses).toContain(201);
    expect(statuses).toContain(409);
  });

  it.each([
    'http://shop.example.com/webhooks',
    'https://user:password@shop.example.com/webhooks',
    'https://localhost/webhooks',
    'https://10.0.0.1/webhooks',
    'https://169.254.169.254/latest/meta-data',
    'not a url',
  ])('refuses %s', async (badUrl) => {
    await call('post').send({ url: badUrl }).expect(400);
  });

  it.each([
    [UserRole.DEVELOPER, 200],
    [UserRole.VIEWER, 403],
  ])('answers a %s with %i', async (role, status) => {
    const member = await addMerchant(role);
    await call('get', '', member.token).expect(status);
  });

  it('refuses API keys and logged-out callers', async () => {
    const { secretKey } = await app
      .get(ApiKeysService)
      .create(merchantId, 'Test key');

    await call('get', '', secretKey).expect(401);
    await request(app.getHttpServer()).get(path).expect(401);
  });

  it('sends a signed event when a payment succeeds', async () => {
    const { id: endpointId, secret } = await register();
    const { id, reference } = await startPayment();

    await finish(id, 'SUCCESS');
    expect(transport.filter({ endpointId })).toHaveLength(0);
    await deliver();

    const sent = transport.single({ endpointId });
    expect(sent.type).toBe('charge.success');
    expect(sent.isSignedWith(secret)).toBe(true);
    expect(sent.data).toEqual({
      reference,
      amount: 500_000,
      fee: 17_500,
      currency: 'NGN',
      status: 'SUCCESS',
      customerEmail: 'customer@example.com',
      metadata: { orderId: 'ORDER-1001' },
    });
  });

  it('sends an event when a payment fails, but not when it is abandoned', async () => {
    const { id: endpointId } = await register();
    await finish((await startPayment()).id, 'ABANDONED');
    const { id, reference } = await startPayment();
    await finish(id, 'FAILED');

    await deliver();

    const sent = transport.single({ endpointId });
    expect(sent.type).toBe('charge.failed');
    expect(sent.data).toMatchObject({ reference, fee: null, status: 'FAILED' });
  });

  it('sends an event when a payment is refunded', async () => {
    const { id, reference } = await startPayment();
    await finish(id, 'SUCCESS');
    await deliver();
    const { id: endpointId } = await register();

    const refund = await app
      .get(RefundsService)
      .create(merchantId, { reference, amount: 100_000 });
    await deliver();

    const sent = transport.single({ endpointId });
    expect(sent.type).toBe('refund.processed');
    expect(sent.data).toEqual({
      id: refund.id,
      reference,
      amount: 100_000,
      currency: 'NGN',
      createdAt: refund.createdAt.toISOString(),
    });
  });

  it('sends nothing when the payment change is rolled back', async () => {
    const { id: endpointId } = await register();
    const { id } = await startPayment();

    await expect(
      prisma.$transaction(async (tx) => {
        await app.get(TransactionsService).changeStatus(tx, id, 'SUCCESS');
        throw new Error('Something else failed');
      }),
    ).rejects.toThrow('Something else failed');
    await deliver();

    expect(transport.filter({ endpointId })).toHaveLength(0);
  });

  it("never sends one merchant's events to another", async () => {
    const { id: endpointId } = await register();
    ({ id: merchantId } = await addMerchant());
    await finish((await startPayment()).id, 'SUCCESS');

    await deliver();

    expect(transport.filter({ endpointId })).toHaveLength(0);
  });

  it('tries again later when the server fails', async () => {
    await register();
    await finish((await startPayment()).id, 'SUCCESS');
    transport.respondWith(500);

    expect(await deliver()).toMatchObject({ retried: 1, failed: 0 });
    expect(await deliver()).toMatchObject({ claimed: 0 }); // still waiting
  });

  it('lists deliveries newest first, in pages and by status', async () => {
    await register();
    await finish((await startPayment()).id, 'SUCCESS');
    await deliver();
    await finish((await startPayment()).id, 'FAILED');
    transport.respondWith(500);
    await deliver();

    const first = await log('get', '?limit=1').expect(200);
    expect(first.body).toEqual({
      data: [
        {
          id: expect.any(String),
          webhookId: expect.stringMatching(/^msg_/),
          type: 'charge.failed',
          status: 'pending',
          failureReason: null,
          attempts: 1,
          lastStatusCode: 500,
          nextAttemptAt: expect.any(String),
          createdAt: expect.any(String),
        },
      ],
      nextOffset: 1,
    });
    const second = await log('get', '?limit=1&offset=1').expect(200);
    expect(second.body.data).toMatchObject([{ type: 'charge.success' }]);
    expect(second.body.nextOffset).toBeNull();

    const succeeded = await log('get', '?status=succeeded').expect(200);
    expect(succeeded.body.data).toEqual(second.body.data);
  });

  it('replays a delivery with the same webhook-id and keeps its history', async () => {
    const { id: endpointId } = await register();
    const { id, reference } = await startPayment();
    await finish(id, 'SUCCESS');
    transport.respondWith(500);
    await deliver();
    const list = await log('get').expect(200);
    const deliveryId = list.body.data[0].id;

    const replayed = await log('post', `/${deliveryId}/replay`).expect(202);
    expect(replayed.body).toMatchObject({ status: 'pending', attempts: 0 });
    transport.respondWith(200);
    await deliver();

    const details = await log('get', `/${deliveryId}`).expect(200);
    expect(details.body).toMatchObject({
      status: 'succeeded',
      event: { type: 'charge.success', data: { reference } },
      history: [
        { attempt: 1, statusCode: 500, error: expect.any(String) },
        { attempt: 1, statusCode: 200, error: null },
      ],
    });
    const webhookIds = transport
      .filter({ endpointId })
      .map(({ messageId }) => messageId);
    expect(webhookIds).toEqual([
      details.body.webhookId,
      details.body.webhookId,
    ]);
  });

  it('deletes finished deliveries after 30 days', async () => {
    await register();
    await finish((await startPayment()).id, 'SUCCESS');
    await finish((await startPayment()).id, 'FAILED');
    await deliver();
    const old = Date.now() - 31 * 24 * 60 * 60 * 1000;
    await prisma.$executeRaw`
      UPDATE test_webhooks.deliveries SET completed_at = ${old}
      WHERE tenant = ${merchantId} AND type = 'charge.failed'`;

    await app.get(WebhookDeliveriesService).deleteOld();

    const list = await log('get').expect(200);
    expect(list.body.data).toMatchObject([{ type: 'charge.success' }]);
  });

  it('protects the delivery log', async () => {
    await register();
    await finish((await startPayment()).id, 'SUCCESS');
    await deliver();
    const list = await log('get').expect(200);
    const deliveryId = list.body.data[0].id;
    const other = await addMerchant();
    const viewer = await addMerchant(UserRole.VIEWER);

    expect((await log('get', '', other.token)).body.data).toEqual([]);
    await log('get', `/${deliveryId}`, other.token).expect(404);
    await log('post', `/${deliveryId}/replay`, other.token).expect(404);
    await log('get', '', viewer.token).expect(403);
    await request(app.getHttpServer())
      .get('/v1/webhooks/deliveries')
      .expect(401);
  });

  it.each(['?limit=0', '?limit=101', '?offset=-1', '?status=lost'])(
    'refuses %s',
    async (query) => {
      await log('get', query).expect(400);
    },
  );

  it('changes, rotates and deletes an endpoint', async () => {
    const { id, secret } = await register();
    const newUrl = 'https://new.example.com/webhooks';

    const updated = await call('patch', `/${id}`)
      .send({ url: newUrl, enabled: false })
      .expect(200);
    expect(updated.body).toMatchObject({
      url: newUrl,
      enabled: false,
      disabledReason: 'manual',
    });
    await call('patch', `/${id}`).send({ url: null }).expect(400);

    const rotated = await call('post', `/${id}/rotate-secret`).expect(201);
    expect(rotated.body.secret).toMatch(/^whsec_/);
    expect(rotated.body.secret).not.toBe(secret);

    await call('delete', `/${id}`).expect(204);
    expect((await call('get').expect(200)).body).toEqual([]);
  });

  it("hides one merchant's endpoint from another", async () => {
    const { id } = await register();
    const other = await addMerchant();

    await call('patch', `/${id}`, other.token)
      .send({ enabled: false })
      .expect(404);
    await call('post', `/${id}/rotate-secret`, other.token).expect(404);
    await call('delete', `/${id}`, other.token).expect(404);
    await call('delete', `/${randomUUID()}`).expect(404);
  });
});
