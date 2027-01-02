import { AuthorizationModule } from '@nestjs/authorization';
import { Module, ValidationPipe } from '@nestjs/common';
import { ConditionalModule, ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD, APP_PIPE } from '@nestjs/core';
import { IdempotencyModule } from '@nestjs/idempotency';
import { InMemoryMailTransport, MailModule } from '@nestjs/mail';
import { createObserveModule } from '@nestjs/observe';
import { ScheduleModule } from '@nestjs/schedule';
import { minutes, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ApiKeysModule } from './api-keys/api-keys.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { loginThrottler } from './auth/login-throttler.js';
import { CurrentUserDto } from './auth/dto/current-user.dto.js';
import { validateEnv } from './config/env.validation.js';
import { HealthModule } from './health/health.module.js';
import { PrismaIdempotencyStore } from './idempotency/prisma-idempotency.store.js';
import { InvitationsModule } from './invitations/invitations.module.js';
import { BrevoTransport } from './mail/brevo.transport.js';
import { MerchantsModule } from './merchants/merchants.module.js';
import { MockProviderModule } from './mock-provider/mock-provider.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ReconciliationModule } from './reconciliation/reconciliation.module.js';
import { RefundsModule } from './refunds/refunds.module.js';
import { TransactionsModule } from './transactions/transactions.module.js';
import { WalletModule } from './wallet/wallet.module.js';
import { MerchantWebhooksModule } from './webhooks/merchant-webhooks.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    PrismaModule,
    MailModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        // Tests must never send real email.
        transport:
          config.getOrThrow<string>('NODE_ENV') === 'test'
            ? new InMemoryMailTransport()
            : new BrevoTransport(config.getOrThrow<string>('BREVO_API_KEY')),
        from: {
          name: config.getOrThrow<string>('BREVO_SENDER_NAME'),
          address: config.getOrThrow<string>('BREVO_SENDER_EMAIL'),
        },
        // One attempt, because the user is waiting. They can ask for a new email.
        retry: false,
      }),
    }),
    ThrottlerModule.forRoot({
      errorMessage: 'Too many requests. Please try again later',
      throttlers: [
        { name: 'default', ttl: minutes(1), limit: 100 },
        loginThrottler,
      ],
    }),
    ScheduleModule.forRoot(),
    AuthModule,
    AuthorizationModule.forRoot(),
    IdempotencyModule.forRoot({
      // Each merchant has its own keys, so one can never see another's response.
      scope: (req: { user: CurrentUserDto }) => req.user.merchantId,
    }),
    ApiKeysModule,
    HealthModule,
    InvitationsModule,
    MerchantsModule,
    MerchantWebhooksModule,
    ReconciliationModule,
    RefundsModule,
    TransactionsModule,
    WalletModule,
    ConditionalModule.registerWhen(
      MockProviderModule,
      (env) => env.MOCK_PROVIDER_ENABLED === 'true',
    ),
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'sika-be',
    }),
  ],
  controllers: [AppController],
  providers: [
    AppService,
    PrismaIdempotencyStore,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
  ],
})
export class AppModule {}
