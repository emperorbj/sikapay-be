import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

describe('Login (e2e)', () => {
  const email = `login-${Date.now()}@example.com`;
  const password = 'correct-horse-battery';
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let merchantId: string;
  let token: string;

  const login = (payload: object) =>
    request(app.getHttpServer()).post('/auth/login').send(payload);
  const me = (accessToken: string) =>
    request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);

    const registered = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ businessName: 'Ada Stores', name: 'Ada Obi', email, password })
      .expect(201);
    merchantId = registered.body.merchant.id;

    const response = await login({ email: email.toUpperCase(), password });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      accessToken: expect.any(String),
      expiresIn: 3600,
    });
    token = response.body.accessToken;
  });

  afterAll(async () => {
    if (merchantId) {
      await prisma.user.deleteMany({ where: { merchantId } });
      await prisma.merchant.deleteMany({ where: { id: merchantId } });
    }
    await app.close();
  });

  it('returns the logged-in user', async () => {
    const response = await me(token).expect(200);

    expect(response.body).toEqual({
      id: expect.any(String),
      merchantId,
      name: 'Ada Obi',
      email,
      role: 'OWNER',
      emailVerifiedAt: null,
    });
  });

  it('rejects a missing or changed token', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);
    await me(`${token}x`).expect(401);
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const wrongPassword = await login({ email, password: 'wrong' });
    const unknownEmail = await login({ email: `no-${email}`, password });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it('blocks the sixth attempt for one email', async () => {
    const attempt = { email: `blocked-${email}`, password: 'wrong' };
    for (let count = 0; count < 5; count++) {
      await login(attempt).expect(401);
    }

    await login(attempt).expect(429);
  });

  it('rejects a valid token once the user is removed', async () => {
    await prisma.user.delete({ where: { email } });

    await me(token).expect(401);
  });
});
