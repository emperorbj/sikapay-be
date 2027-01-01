import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import type { UserRole } from './../src/generated/prisma/client.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

describe('Invitations (e2e)', () => {
  const password = 'correct-horse-battery';
  const merchantIds: string[] = [];
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let mailbox: InMemoryMailTransport;
  let merchantId: string;
  let owner: string;
  let admin: string;
  let viewer: string;
  let otherOwner: string;
  let email: string;
  let testNumber = 0;

  const addMerchant = async () => {
    const merchant = await prisma.merchant.create({
      data: { businessName: 'Test Shop' },
    });
    merchantIds.push(merchant.id);
    return merchant.id;
  };

  const addUser = async (
    toMerchantId: string,
    role: UserRole,
    emailVerifiedAt: Date | null = new Date(),
  ) => {
    const user = await prisma.user.create({
      data: {
        merchantId: toMerchantId,
        role,
        name: 'Test User',
        email: `${role}-${toMerchantId}@example.com`.toLowerCase(),
        passwordHash: 'not-a-real-hash',
        emailVerifiedAt,
      },
    });
    const { accessToken } = await app
      .get(TokenService)
      .issue(user.id, { claims: { tokenVersion: user.tokenVersion } });
    return accessToken;
  };

  const call = (method: 'get' | 'post' | 'delete', token: string, path = '') =>
    request(app.getHttpServer())
      [method](`/v1/invitations${path}`)
      .set('Authorization', `Bearer ${token}`);
  const invite = (token: string, role = 'DEVELOPER', to = email) =>
    call('post', token).send({ email: to, role });
  const accept = (token: string | null, extra: object = {}) =>
    request(app.getHttpServer())
      .post('/v1/invitations/accept')
      .send({ token, name: 'Tunde Bello', password, ...extra });
  const emailedToken = () =>
    mailbox
      .assertSent({ to: email })
      .link('/accept-invitation')
      .searchParams.get('token');

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    mailbox = app.get(MailTransport);

    merchantId = await addMerchant();
    owner = await addUser(merchantId, 'OWNER');
    admin = await addUser(merchantId, 'ADMIN');
    viewer = await addUser(merchantId, 'VIEWER');
    otherOwner = await addUser(await addMerchant(), 'OWNER');
  });

  beforeEach(() => {
    mailbox.clear();
    email = `invited-${Date.now()}-${testNumber++}@example.com`;
  });

  afterAll(async () => {
    const where = { merchantId: { in: merchantIds } };
    await prisma.invitation.deleteMany({ where });
    await prisma.user.deleteMany({ where });
    await prisma.merchant.deleteMany({ where: { id: { in: merchantIds } } });
    await app.close();
  });

  it('adds the person to the same merchant with the invited role', async () => {
    const invited = await invite(admin).expect(201);
    expect(invited.body).toEqual({
      id: expect.any(String),
      email,
      role: 'DEVELOPER',
      expiresAt: expect.any(String),
      createdAt: expect.any(String),
    });
    const token = emailedToken();
    await accept(token, { role: 'ADMIN' }).expect(400);

    const accepted = await accept(token).expect(201);

    expect(accepted.body).toEqual({
      id: expect.any(String),
      name: 'Tunde Bello',
      email,
      role: 'DEVELOPER',
    });
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.merchantId).toBe(merchantId);
    expect(user.emailVerifiedAt).not.toBeNull();
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(200);
  });

  it('lets only one of two simultaneous accepts through', async () => {
    await invite(owner).expect(201);
    const token = emailedToken();

    const responses = await Promise.all([accept(token), accept(token)]);

    expect(
      responses.map((response) => response.status).sort((a, b) => a - b),
    ).toEqual([201, 400]);
  });

  it('limits who can invite, and with which role', async () => {
    const unverified = await addUser(await addMerchant(), 'OWNER', null);

    await invite(viewer).expect(403);
    await invite(unverified).expect(403);
    await invite(admin, 'ADMIN').expect(403);
    await invite(owner, 'OWNER').expect(400);
    await invite(owner, 'ADMIN').expect(201);
  });

  it('rejects an email that already has an account', async () => {
    const existing = `owner-${merchantId}@example.com`;

    await invite(owner, 'VIEWER', existing).expect(409);
  });

  it('replaces the old link when someone is invited again', async () => {
    await invite(owner).expect(201);
    const oldToken = emailedToken();

    await invite(owner, 'VIEWER').expect(201);

    await accept(oldToken).expect(400);
    const accepted = await accept(emailedToken()).expect(201);
    expect(accepted.body.role).toBe('VIEWER');
  });

  it('rejects an expired invitation and leaves it out of the list', async () => {
    const { body } = await invite(owner).expect(201);
    await prisma.invitation.update({
      where: { id: body.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    await accept(emailedToken()).expect(400);

    const list = await call('get', owner).expect(200);
    expect(list.body).not.toContainEqual(
      expect.objectContaining({ id: body.id }),
    );
  });

  it('lists and cancels only your own invitations', async () => {
    const { body } = await invite(owner).expect(201);
    const pending = expect.objectContaining({ id: body.id });

    const others = await call('get', otherOwner).expect(200);
    expect(others.body).toEqual([]);
    await call('delete', otherOwner, `/${body.id}`).expect(404);
    const own = await call('get', owner).expect(200);
    expect(own.body).toContainEqual(pending);

    await call('delete', owner, `/${body.id}`).expect(204);

    await accept(emailedToken()).expect(400);
  });
});
