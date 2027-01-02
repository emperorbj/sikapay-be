import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { setupApp } from './../src/setup-app.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it.each(['/', '/docs'])('sends security headers from %s', async (path) => {
    const { headers } = await request(app.getHttpServer())
      .get(path)
      .expect(200);

    expect(headers).toMatchObject({
      'content-security-policy': expect.stringContaining("script-src 'self'"),
      'strict-transport-security': expect.stringContaining('max-age='),
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
    });
    expect(headers).not.toHaveProperty('x-powered-by');
  });

  it('reports that it is healthy', async () => {
    await request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it('reports a broken database without details', async () => {
    vi.spyOn(app.get(PrismaService), '$queryRaw').mockRejectedValue(
      new Error('secret database address'),
    );

    const { body } = await request(app.getHttpServer())
      .get('/health')
      .expect(503);
    expect(body.message).toBe('The database cannot be reached');
    expect(JSON.stringify(body)).not.toContain('secret');
  });

  it('lets only the dashboard call it from a browser', async () => {
    const { headers } = await request(app.getHttpServer())
      .get('/')
      .set('Origin', 'https://evil.example.com');

    expect(headers['access-control-allow-origin']).toBe(
      new URL(app.get(ConfigService).getOrThrow<string>('APP_URL')).origin,
    );
  });

  afterEach(async () => {
    await app.close();
  });
});
