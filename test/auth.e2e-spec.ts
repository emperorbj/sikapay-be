import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

describe('POST /auth/register (e2e)', () => {
  const email = `register-${Date.now()}@example.com`;
  const body = {
    businessName: 'Ada Stores',
    name: 'Ada Obi',
    email,
    password: 'correct-horse-battery',
  };
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const register = (payload: object) =>
    request(app.getHttpServer()).post('/auth/register').send(payload);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterEach(async () => {
    const users = await prisma.user.findMany({ where: { email } });
    await prisma.user.deleteMany({ where: { email } });
    await prisma.merchant.deleteMany({
      where: { id: { in: users.map((user) => user.merchantId) } },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates a merchant and its owner', async () => {
    const response = await register({
      ...body,
      email: ` ${email.toUpperCase()} `,
    }).expect(201);

    expect(response.body).toEqual({
      merchant: {
        id: expect.any(String),
        businessName: 'Ada Stores',
        createdAt: expect.any(String),
      },
      user: {
        id: expect.any(String),
        name: 'Ada Obi',
        email,
        role: 'OWNER',
      },
    });

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.merchantId).toBe(response.body.merchant.id);
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('allows only one of two simultaneous sign-ups', async () => {
    const responses = await Promise.all([register(body), register(body)]);

    expect(
      responses.map((response) => response.status).sort((a, b) => a - b),
    ).toEqual([201, 409]);
  });

  it.each([
    ['an invalid email', { email: 'not-an-email' }],
    ['a short password', { password: 'short' }],
    ['a blank business name', { businessName: '   ' }],
    ['an unknown field', { role: 'ADMIN' }],
  ])('rejects %s', async (_case, change) => {
    await register({ ...body, ...change }).expect(400);
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  });
});
