import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { setupApp } from './../src/setup-app.js';

describe('Trust proxy (e2e)', () => {
  let app: INestApplication<App>;

  const start = async (hops: string) => {
    vi.stubEnv('TRUST_PROXY_HOPS', hops);
    vi.resetModules();
    const { AppModule } = await import('./../src/app.module.js');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
  };
  // How many requests this visitor has left in the current minute.
  const remaining = async (visitor: string) => {
    const { headers } = await request(app.getHttpServer())
      .get('/')
      .set('X-Forwarded-For', visitor)
      .expect(200);
    return Number(headers['x-ratelimit-remaining']);
  };

  afterEach(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });

  it('gives each visitor their own limit behind a proxy', async () => {
    await start('1');

    expect(await remaining('203.0.113.1')).toBe(99);
    expect(await remaining('203.0.113.1')).toBe(98);
    expect(await remaining('203.0.113.2')).toBe(99);
  });

  it('ignores the header without a proxy, because anyone can fake it', async () => {
    await start('0');

    expect(await remaining('203.0.113.1')).toBe(99);
    expect(await remaining('203.0.113.2')).toBe(98);
  });
});
