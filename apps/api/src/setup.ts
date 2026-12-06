import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { ProblemFilter } from './common/problem.filter.js';

export const API_PREFIX = 'api/v1';

/** Configuration commune à l'application réelle et aux tests. */
export function configureApp(app: INestApplication, corsOrigins: string[]) {
  app.setGlobalPrefix(API_PREFIX);
  app.use(cookieParser());
  app.useGlobalFilters(new ProblemFilter());
  app.enableCors({ origin: corsOrigins, credentials: true });
  app.enableShutdownHooks();

  const doc = new DocumentBuilder()
    .setTitle('Xellou Sam API')
    .setDescription(
      'API de la plateforme Xellou Sam (Web aujourd’hui, mobile demain). Erreurs au format application/problem+json.',
    )
    .setVersion('0.2.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, doc), {
    jsonDocumentUrl: 'api/openapi.json',
  });
}
