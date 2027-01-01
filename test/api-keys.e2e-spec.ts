import { createHash } from 'node:crypto';
import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import type { UserRole } from './../src/generated/prisma/client.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

describe('API keys (e2e)', () => {
  const merchantIds: string[] = [];
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: string;
  let viewer: string;
  let otherOwner: string;

  const addMerchant = async () => {
    const merchant = await prisma.merchant.create({
      data: { businessName: 'Test Shop' },
    });
    merchantIds.push(merchant.id);
    return merchant.id;
  };

  const addUser = async (merchantId: string, role: UserRole) => {
    const user = await prisma.user.create({
      data: {
        merchantId,
        role,
        name: 'Test User',
        email: `${role}-${merchantId}@example.com`.toLowerCase(),
        passwordHash: 'not-a-real-hash',
      },
    });
    const { accessToken } = await app
      .get(TokenService)
      .issue(user.id, { claims: { tokenVersion: user.tokenVersion } });
    return accessToken;
  };

  const call = (method: 'get' | 'post' | 'delete', token: string, path = '') =>
    request(app.getHttpServer())
      [method](`/v1/api-keys${path}`)
      .set('Authorization', `Bearer ${token}`);

  const createKey = async () => {
    const response = await call('post', owner)
      .send({ name: 'Online store' })
      .expect(201);
    return response.body;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);

    const merchantId = await addMerchant();
    owner = await addUser(merchantId, 'OWNER');
    viewer = await addUser(merchantId, 'VIEWER');
    otherOwner = await addUser(await addMerchant(), 'OWNER');
  });

  afterAll(async () => {
    const where = { merchantId: { in: merchantIds } };
    await prisma.apiKey.deleteMany({ where });
    await prisma.user.deleteMany({ where });
    await prisma.merchant.deleteMany({ where: { id: { in: merchantIds } } });
    await app.close();
  });

  it('shows the secret once and stores only its hash', async () => {
    const created = await createKey();
    expect(created.publicKey).toMatch(/^pk_test_[0-9a-f]{48}$/);
    expect(created.secretKey).toMatch(/^sk_test_[0-9a-f]{48}$/);

    const stored = await prisma.apiKey.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(JSON.stringify(stored)).not.toContain(created.secretKey);
    expect(stored.secretKeyHash).toBe(
      createHash('sha256').update(created.secretKey).digest('hex'),
    );

    const list = await call('get', owner).expect(200);
    const { secretKey: _secretKey, ...safeFields } = created;
    expect(list.body).toContainEqual(safeFields);
  });

  it('rotates a key only once when two requests arrive together', async () => {
    const { id, secretKey } = await createKey();
    const responses = await Promise.all([
      call('post', owner, `/${id}/rotate`),
      call('post', owner, `/${id}/rotate`),
    ]);

    expect(
      responses.map((response) => response.status).sort((a, b) => a - b),
    ).toEqual([201, 404]);
    const rotated = responses.find((response) => response.status === 201);
    expect(rotated?.body.name).toBe('Online store');
    expect(rotated?.body.secretKey).not.toBe(secretKey);

    const old = await prisma.apiKey.findUniqueOrThrow({ where: { id } });
    expect(old.revokedAt).not.toBeNull();
  });

  it('revokes a key', async () => {
    const { id } = await createKey();

    await call('delete', owner, `/${id}`).expect(204);
    await call('delete', owner, `/${id}`).expect(404);
  });

  it('refuses viewers and logged-out callers', async () => {
    await call('get', viewer).expect(403);
    await call('post', viewer).send({ name: 'Online store' }).expect(403);
    await request(app.getHttpServer()).get('/v1/api-keys').expect(401);
  });

  it("hides one merchant's keys from another", async () => {
    const { id } = await createKey();

    const list = await call('get', otherOwner).expect(200);
    expect(list.body).toEqual([]);
    await call('post', otherOwner, `/${id}/rotate`).expect(404);
    await call('delete', otherOwner, `/${id}`).expect(404);

    const key = await prisma.apiKey.findUniqueOrThrow({ where: { id } });
    expect(key.revokedAt).toBeNull();
  });

  it('rejects an invalid name or ID', async () => {
    await call('post', owner).send({ name: ' ' }).expect(400);
    await call('delete', owner, '/not-a-uuid').expect(400);
  });
});
