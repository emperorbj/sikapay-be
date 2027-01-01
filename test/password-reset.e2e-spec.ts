import { INestApplication } from '@nestjs/common';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

describe('Password reset (e2e)', () => {
  const password = 'correct-horse-battery';
  const newPassword = 'new-correct-horse-battery';
  const subject = 'Reset your password';
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let mailbox: InMemoryMailTransport;
  let email: string;
  let merchantId: string;
  let testNumber = 0;

  const post = (path: string, body: object) =>
    request(app.getHttpServer()).post(path).send(body);
  const login = (withPassword: string) =>
    post('/auth/login', { email, password: withPassword });
  const reset = (token: string | null, withPassword = newPassword) =>
    post('/auth/reset-password', { token, password: withPassword });
  const findUser = () => prisma.user.findUniqueOrThrow({ where: { email } });

  const requestToken = async () => {
    mailbox.clear();
    await post('/auth/forgot-password', { email }).expect(202);
    // The email is sent after the response, so wait for it.
    const mail = await vi.waitFor(() =>
      mailbox.assertSent({ to: email, subject }),
    );
    return mail.link('/reset-password').searchParams.get('token');
  };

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
    email = `reset-${Date.now()}-${testNumber++}@example.com`;
    const response = await post('/auth/register', {
      businessName: 'Ada Stores',
      name: 'Ada Obi',
      email,
      password,
    }).expect(201);
    merchantId = response.body.merchant.id;
  });

  afterEach(async () => {
    await prisma.user.deleteMany({ where: { merchantId } });
    await prisma.merchant.deleteMany({ where: { id: merchantId } });
  });

  afterAll(async () => {
    await app.close();
  });

  it('changes the password once and logs the user out everywhere', async () => {
    const me = (accessToken: string) =>
      request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${accessToken}`);
    const before = await login(password).expect(200);
    await me(before.body.accessToken).expect(200);
    const token = await requestToken();
    expect((await findUser()).passwordResetTokenHash).not.toBe(token);

    await reset(token).expect(204);
    await reset(token).expect(400);

    await me(before.body.accessToken).expect(401);
    await login(password).expect(401);
    const after = await login(newPassword).expect(200);
    await me(after.body.accessToken).expect(200);
  });

  it('gives the same answer for an unknown email, and sends nothing', async () => {
    const unknown = `no-${email}`;

    const response = await post('/auth/forgot-password', { email: unknown });
    await requestToken();

    expect(response.status).toBe(202);
    expect(response.body).toEqual({});
    mailbox.assertNotSent({ to: unknown });
  });

  it('rejects bad tokens and short passwords', async () => {
    const { passwordHash } = await findUser();
    const token = await requestToken();

    await reset('short').expect(400);
    await reset('x'.repeat(43)).expect(400);
    await reset(token, 'short').expect(400);
    await prisma.user.update({
      where: { email },
      data: { passwordResetExpiresAt: new Date(Date.now() - 1000) },
    });
    await reset(token).expect(400);

    expect((await findUser()).passwordHash).toBe(passwordHash);
  });

  it('replaces the old link when a new one is requested', async () => {
    const oldToken = await requestToken();
    const newToken = await requestToken();

    await reset(oldToken).expect(400);
    await reset(newToken).expect(204);
  });
});
