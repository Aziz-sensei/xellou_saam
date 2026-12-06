import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

/** Corps d'erreur normalisé RFC 9457 (ex-7807) : application/problem+json (docs/02 §4). */
export interface Problem {
  type: string;
  title: string;
  status: number;
  detail?: string;
  /** Code métier stable, traduisible côté client (ex. « validation_failed »). */
  code: string;
  instance?: string;
  errors?: unknown;
  /** Délai avant de réessayer (limites anti-abus). */
  retryAfterSeconds?: number;
  /** Essais restants (code SMS). */
  attemptsLeft?: number;
}

const CODE_BY_STATUS: Record<number, string> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  413: 'payload_too_large',
  422: 'validation_failed',
  429: 'too_many_requests',
  503: 'service_unavailable',
};

export function toProblem(exception: unknown, path?: string): Problem {
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const body = exception.getResponse();
    const obj = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
    const message = typeof body === 'string' ? body : obj.message;
    return {
      type: 'about:blank',
      title: typeof obj.error === 'string' ? obj.error : exception.name,
      status,
      detail: Array.isArray(message)
        ? message.join(' ; ')
        : typeof message === 'string'
          ? message
          : undefined,
      code: typeof obj.code === 'string' ? obj.code : (CODE_BY_STATUS[status] ?? 'http_error'),
      instance: path,
      ...(obj.errors !== undefined ? { errors: obj.errors } : {}),
      ...(typeof obj.retryAfterSeconds === 'number'
        ? { retryAfterSeconds: obj.retryAfterSeconds }
        : {}),
      ...(typeof obj.attemptsLeft === 'number' ? { attemptsLeft: obj.attemptsLeft } : {}),
    };
  }
  return {
    type: 'about:blank',
    title: 'Internal Server Error',
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    detail: 'Une erreur inattendue est survenue.',
    code: 'internal_error',
    instance: path,
  };
}

@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger('ProblemFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const problem = toProblem(exception, req.originalUrl);
    if (problem.status >= 500)
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    res.status(problem.status).type('application/problem+json').json(problem);
  }
}
