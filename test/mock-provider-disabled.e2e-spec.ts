import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { MockProviderService } from './../src/mock-provider/mock-provider.service.js';

// Runs before the imports, because AppModule reads the setting when it loads.
vi.hoisted(() => {
  process.env.MOCK_PROVIDER_ENABLED = 'false';
});

describe('Mock provider switched off (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('has no mock provider routes', async () => {
    expect(() => app.get(MockProviderService, { strict: false })).toThrow();
    const response = await request(app.getHttpServer())
      .post('/v1/mock-provider/payments/txn_unknown/complete')
      .send({ outcome: 'SUCCESS' })
      .expect(404);

    expect(response.body.message).toContain('Cannot POST');
  });
});
