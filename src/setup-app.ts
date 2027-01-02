import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';

// Shared by main.ts and the tests, so the tests check the real setup.
export function setupApp(app: INestApplication): void {
  const config = app.get(ConfigService);

  // Hosting services pass requests on through their own servers. This tells
  // Express how many, so rate limits use the visitor's address, not theirs.
  app
    .getHttpAdapter()
    .getInstance()
    .set('trust proxy', config.getOrThrow<number>('TRUST_PROXY_HOPS'));

  // Must come before Swagger, or the docs page won't get these headers.
  app.use(
    helmet({
      contentSecurityPolicy: {
        // By default this makes browsers switch to HTTPS, which breaks the docs
        // in Safari at http://localhost.
        directives: { upgradeInsecureRequests: null },
      },
    }),
  );

  // Only the dashboard may call the API from a browser. Servers are not affected.
  app.enableCors({
    origin: new URL(config.getOrThrow<string>('APP_URL')).origin,
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Sikapay API')
    .setDescription('Multi-tenant payment processing API')
    .setVersion('1.0')
    .addBearerAuth()
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        description: 'Secret API key (sk_test_...)',
      },
      'api-key',
    )
    .build();
  SwaggerModule.setup('docs', app, () =>
    SwaggerModule.createDocument(app, swaggerConfig),
  );
}
