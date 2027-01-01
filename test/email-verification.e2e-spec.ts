import { INestApplication } from '@nestjs/common';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

describe('Email verification (e2e)', () => {
  const email = `verify-${Date.now()}@example.com`;
  const password = 'correct-horse-battery';
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let mailbox: InMemoryMailTransport;
  let accessToken: string;

  const register = () =>
    request(app.getHttpServer())
      .post('/auth/register')
      .send({ businessName: 'Ada Stores', name: 'Ada Obi', email, password });
  const verify = (token: string | null) =>
    request(app.getHttpServer()).post('/auth/verify-email').send({ token });
  const resend = () =>
    request(app.getHttpServer())
      .post('/auth/resend-verification')
      .set('Authorization', `Bearer ${accessToken}`);
  const emailedToken = () =>
    mailbox
      .assertSent({ to: email })
      .link('/verify-email')
      .searchParams.get('token');
  const findUser = () => prisma.user.findUniqueOrThrow({ where: { email } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    mailbox = app.get(MailTransport);
  });

  beforeEach(async () => {
    mailbox.clear();
    await register().expect(201);
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(200);
    accessToken = response.body.accessToken;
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

  it('verifies the email once, and stores only a hash of the token', async () => {
    const token = emailedToken();
    expect((await findUser()).emailVerificationTokenHash).not.toBe(token);

    await verify(token).expect(204);
    await verify(token).expect(400);

    expect((await findUser()).emailVerifiedAt).not.toBeNull();
    await resend().expect(409);
  });

  it('rejects malformed, unknown and expired tokens', async () => {
    await verify('short').expect(400);
    await verify('x'.repeat(43)).expect(400);

    await prisma.user.update({
      where: { email },
      data: { emailVerificationExpiresAt: new Date(Date.now() - 1000) },
    });
    await verify(emailedToken()).expect(400);

    expect((await findUser()).emailVerifiedAt).toBeNull();
  });

  it('replaces the old link when a new one is sent', async () => {
    const oldToken = emailedToken();

    await resend().expect(204);

    await verify(oldToken).expect(400);
    await verify(emailedToken()).expect(204);
  });

  it('reports a failed resend', async () => {
    mailbox.failNext(new Error('Mail is down'));

    await resend().expect(503);
  });

  it('still registers the merchant when the email fails', async () => {
    const { merchantId } = await findUser();
    await prisma.user.delete({ where: { email } });
    await prisma.merchant.delete({ where: { id: merchantId } });
    mailbox.failNext(new Error('Mail is down'));

    await register().expect(201);
  });
});
