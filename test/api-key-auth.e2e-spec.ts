import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { ApiKeysService } from './../src/api-keys/api-keys.service.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

describe('API key authentication (e2e)', () => {
  const merchantIds: string[] = [];
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let apiKeys: ApiKeysService;
  let merchantA: string;
  let merchantB: string;

  const addMerchant = async (businessName: string) => {
    const { id } = await prisma.merchant.create({ data: { businessName } });
    merchantIds.push(id);
    return id;
  };

  const get = (path: string, credential: string) =>
    request(app.getHttpServer())
      .get(path)
      .set('Authorization', `Bearer ${credential}`);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    apiKeys = app.get(ApiKeysService);

    merchantA = await addMerchant('Shop A');
    merchantB = await addMerchant('Shop B');
  });

  afterAll(async () => {
    const where = { merchantId: { in: merchantIds } };
    await prisma.apiKey.deleteMany({ where });
    await prisma.user.deleteMany({ where });
    await prisma.merchant.deleteMany({ where: { id: { in: merchantIds } } });
    await app.close();
  });

  it('gives each key access only to its own merchant', async () => {
    const keyA = await apiKeys.create(merchantA, 'Key A');
    const keyB = await apiKeys.create(merchantB, 'Key B');

    const responseA = await get('/v1/merchant', keyA.secretKey).expect(200);
    const responseB = await get('/v1/merchant', keyB.secretKey).expect(200);

    expect(responseA.body).toMatchObject({
      id: merchantA,
      businessName: 'Shop A',
    });
    expect(responseB.body).toMatchObject({
      id: merchantB,
      businessName: 'Shop B',
    });
  });

  it('ignores a merchant ID sent by the caller', async () => {
    const { secretKey } = await apiKeys.create(merchantA, 'Key A');

    const response = await get(
      `/v1/merchant?merchantId=${merchantB}`,
      secretKey,
    ).expect(200);

    expect(response.body.id).toBe(merchantA);
  });

  it('records when a key was last used', async () => {
    const { id, secretKey } = await apiKeys.create(merchantA, 'Key A');

    await get('/v1/merchant', secretKey).expect(200);

    const key = await prisma.apiKey.findUniqueOrThrow({ where: { id } });
    expect(key.lastUsedAt).not.toBeNull();
  });

  it('refuses public, unknown, revoked and rotated keys', async () => {
    const revoked = await apiKeys.create(merchantA, 'Revoked');
    await apiKeys.revoke(merchantA, revoked.id);
    const old = await apiKeys.create(merchantA, 'Rotated');
    const current = await apiKeys.rotate(merchantA, old.id);

    await get('/v1/merchant', current.publicKey).expect(401);
    await get('/v1/merchant', 'sk_test_unknown').expect(401);
    await get('/v1/merchant', revoked.secretKey).expect(401);
    await get('/v1/merchant', old.secretKey).expect(401);
    await get('/v1/merchant', current.secretKey).expect(200);
  });

  it('keeps API keys out of dashboard-only routes', async () => {
    const { id, secretKey } = await apiKeys.create(merchantA, 'Key A');

    await get('/v1/api-keys', secretKey).expect(401);
    await get('/auth/me', secretKey).expect(401);
    await request(app.getHttpServer())
      .post(`/v1/api-keys/${id}/rotate`)
      .set('Authorization', `Bearer ${secretKey}`)
      .expect(401);
  });

  it('also accepts a login token', async () => {
    const user = await prisma.user.create({
      data: {
        merchantId: merchantA,
        role: 'VIEWER',
        name: 'Test User',
        email: `viewer-${merchantA}@example.com`,
        passwordHash: 'not-a-real-hash',
      },
    });
    const { accessToken } = await app
      .get(TokenService)
      .issue(user.id, { claims: { tokenVersion: user.tokenVersion } });

    const response = await get('/v1/merchant', accessToken).expect(200);

    expect(response.body.id).toBe(merchantA);
  });
});
