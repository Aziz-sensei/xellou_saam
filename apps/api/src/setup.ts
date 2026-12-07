import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import { ProblemFilter, type Problem } from './common/problem.filter.js';
import { RateLimitService } from './auth/rate-limit.service.js';
import { RedisService } from './redis/redis.service.js';

export const API_PREFIX = 'api/v1';

export interface AppOptions {
  /** Documentation OpenAPI sur /api/docs. */
  docs?: boolean;
  /** Nombre de proxys de confiance devant l'API (Caddy = 1) ; 0 = connexion directe. */
  trustProxy?: number;
  /** Requêtes par minute et par adresse IP ; absent = pas de limite globale (tests). */
  rateLimitPerMin?: number;
}

/**
 * En‑têtes de sécurité des réponses de l'API (docs/02 §9). L'application Web reçoit les siens
 * de Caddy (politique de contenu, HSTS). Rien n'est mis en cache : les réponses sont personnelles.
 */
function securityHeaders(req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  // La page de documentation a besoin de ses scripts ; tout le reste n'est que des données.
  if (!req.path.startsWith('/api/docs')) {
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
}

/** Routes jamais limitées : messages des colliers (clé dédiée, débit prévisible) et sonde de santé. */
const UNLIMITED = [`/${API_PREFIX}/ingest`, `/${API_PREFIX}/health`];

/** Limite globale par adresse IP et par minute, partagée entre instances (Redis). */
function rateLimit(app: INestApplication, perMin: number) {
  const limiter = new RateLimitService(app.get(RedisService));
  return async (req: Request, res: Response, next: NextFunction) => {
    if (UNLIMITED.some((p) => req.path.startsWith(p))) return next();
    try {
      const r = await limiter.hit(`ip:${req.ip ?? 'unknown'}`, perMin, 60);
      if (r.allowed) return next();
      const body: Problem = {
        type: 'about:blank',
        title: 'Too Many Requests',
        status: 429,
        detail: 'Trop de demandes. Réessayez dans un instant.',
        code: 'too_many_requests',
        retryAfterSeconds: r.retryAfterSeconds,
      };
      res.setHeader('Retry-After', String(r.retryAfterSeconds));
      res.status(429).type('application/problem+json').send(JSON.stringify(body));
    } catch {
      // Redis indisponible : on laisse passer (la sonde de santé signale la panne).
      next();
    }
  };
}

/** Configuration commune à l'application réelle et aux tests. */
export function configureApp(app: INestApplication, corsOrigins: string[], opts: AppOptions = {}) {
  const express = app as NestExpressApplication;
  express.disable('x-powered-by');
  if (opts.trustProxy) express.set('trust proxy', opts.trustProxy);
  app.use(securityHeaders);
  if (opts.rateLimitPerMin) app.use(rateLimit(app, opts.rateLimitPerMin));
  app.setGlobalPrefix(API_PREFIX);
  app.use(cookieParser());
  app.useGlobalFilters(new ProblemFilter());
  app.enableCors({ origin: corsOrigins, credentials: true });
  app.enableShutdownHooks();

  if (opts.docs === false) return;
  const doc = new DocumentBuilder()
    .setTitle('Xellou Sam API')
    .setDescription(
      'API de la plateforme Xellou Sam (Web aujourd’hui, mobile demain). Erreurs au format application/problem+json.',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, doc), {
    jsonDocumentUrl: 'api/openapi.json',
  });
}
