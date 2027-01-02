import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboxModule, OutboxStorage } from '@nestjs/outbox';
import { PostgresOutboxStore } from '@nestjs/outbox/postgres';
import { WebhooksModule, WebhooksStorage } from '@nestjs/webhooks';
import { fromPrisma, PostgresWebhookStore } from '@nestjs/webhooks/postgres';
import { PrismaService } from '../prisma/prisma.service.js';
import { WebhookDeliveriesController } from './webhook-deliveries.controller.js';
import { WebhookDeliveriesService } from './webhook-deliveries.service.js';
import { WEBHOOK_EVENTS } from './webhook-events.js';
import { WebhookEndpointsController } from './webhook-endpoints.controller.js';
import { WebhookEndpointsService } from './webhook-endpoints.service.js';
import { WebhookPolicy } from './webhook.policy.js';

const isEnv = (config: ConfigService, name: string): boolean =>
  config.getOrThrow<string>('NODE_ENV') === name;

// Tests get their own tables, so a running dev server can't send their events.
const schemaFor = (config: ConfigService, name: string): string =>
  isEnv(config, 'test') ? `test_${name}` : `nest_${name}`;

@Module({
  imports: [
    // The outbox saves each event in the same database transaction as the
    // payment change, then hands it over for sending.
    OutboxModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        // Tests send events themselves, when they are ready to check them.
        relay: { enabled: !isEnv(config, 'test') },
      }),
    }),
    WebhooksModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        eventTypes: WEBHOOK_EVENTS,
        // Waits up to 1m, 5m, 25m, 2h and 10h between the six attempts.
        retry: {
          attempts: 6,
          backoff: { delay: '1m', factor: 5, maxDelay: '12h' },
        },
        delivery: {
          // Only while developing, where the merchant's server is your computer.
          allowHttp: isEnv(config, 'development'),
          allowPrivateNetworks: isEnv(config, 'development'),
        },
        worker: { enabled: !isEnv(config, 'test') },
        encryption: {
          keys: [config.getOrThrow<string>('WEBHOOKS_ENCRYPTION_KEY')],
        },
      }),
    }),
  ],
  controllers: [WebhookEndpointsController, WebhookDeliveriesController],
  providers: [
    WebhookEndpointsService,
    WebhookDeliveriesService,
    WebhookPolicy,
    // Each package creates and updates its own tables, in its own schema.
    {
      provide: PostgresOutboxStore,
      inject: [PrismaService, ConfigService, OutboxStorage],
      useFactory: (
        prisma: PrismaService,
        config: ConfigService,
        storage: OutboxStorage,
      ) =>
        new PostgresOutboxStore(
          { executor: fromPrisma(prisma), schema: schemaFor(config, 'outbox') },
          storage,
        ),
    },
    {
      provide: PostgresWebhookStore,
      inject: [PrismaService, ConfigService, WebhooksStorage],
      useFactory: (
        prisma: PrismaService,
        config: ConfigService,
        storage: WebhooksStorage,
      ) =>
        new PostgresWebhookStore(
          {
            executor: fromPrisma(prisma),
            schema: schemaFor(config, 'webhooks'),
          },
          storage,
        ),
    },
  ],
})
export class MerchantWebhooksModule {}
