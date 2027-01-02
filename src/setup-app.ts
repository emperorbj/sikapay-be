import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';

// Shared by main.ts and the tests, so the tests check the real setup.
export function setupApp(app: INestApplication): void {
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
