import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';

/** Shared by main.ts and the tests, so the tests run the same app that gets deployed. */
export function setupApp(app: NestExpressApplication) {
  app.use(helmet());
  app.set('trust proxy', 1); // behind one proxy (Render), so rate limits see the real client IP
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();

  const spec = new DocumentBuilder()
    .setTitle('Wallet Ledger API')
    .setDescription('Double-entry wallet API with idempotent transfers and signed deposit webhooks.')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, spec));
}
