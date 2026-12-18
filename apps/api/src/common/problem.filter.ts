import { type ArgumentsHost, Catch, type ExceptionFilter, HttpStatus } from '@nestjs/common';
import {
  CacheDirective,
  ErrorCode,
  HttpHeader,
  MediaType,
  type Problem,
  ProblemType,
} from '@pms/contracts';
import type { Request, Response } from 'express';
import { STATUS_CODES } from 'node:http';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Prisma } from '../generated/prisma/client.js';
import { LogLevel } from '../config/env.js';
import { databaseCode, mapError } from './error-mapping.js';
import { ERROR_CODE_LOCAL, requestId as newRequestId, pathOnly } from './logging.js';

/** Log-safe facts about an error: never `meta`, bodies or values (they can hold patient data). */
function describe(err: unknown): Record<string, unknown> {
  if (!(err instanceof Error)) return { type: typeof err };
  const facts: Record<string, unknown> = { type: err.name, message: err.message, stack: err.stack };
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    facts['prismaCode'] = err.code;
    facts['dbCode'] = databaseCode(err);
    facts['message'] = `Prisma ${err.code}`; // Prisma messages can quote values
  }
  return facts;
}

/** Turns every error into an application/problem+json response (RFC 9457) with the request id. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  constructor(@InjectPinoLogger(ProblemFilter.name) private readonly logger: PinoLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request & { id?: unknown }>();
    const res = http.getResponse<Response>();
    const mapped = mapError(exception);
    // Errors from the body parser happen before the request-logging middleware assigns an id.
    const early = typeof req.id !== 'string';
    const requestId = typeof req.id === 'string' ? req.id : newRequestId(req, res);
    if (early) {
      const path = pathOnly(req.originalUrl ?? req.url);
      this.logger.warn(
        {
          req: { id: requestId, method: req.method, path },
          ip: req.ip,
          errorCode: mapped.errorCode,
        },
        'request rejected before routing',
      );
    }

    if (mapped.status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      // A 503 is an expected, handled outage; only an unexplained 500 is an error.
      const level = mapped.errorCode === ErrorCode.InternalError ? LogLevel.Error : LogLevel.Warn;
      this.logger[level](
        { errorCode: mapped.errorCode, err: describe(exception) },
        'request failed',
      );
    }
    res.locals[ERROR_CODE_LOCAL] = mapped.errorCode; // picked up by the request log line
    if (res.headersSent) return;

    const body: Problem = {
      type: ProblemType.AboutBlank,
      title: STATUS_CODES[mapped.status] ?? 'Error',
      status: mapped.status,
      ...(mapped.detail ? { detail: mapped.detail } : {}),
      instance: pathOnly(req.originalUrl ?? req.url) || '/',
      errorCode: mapped.errorCode,
      requestId,
      ...(mapped.errors ? { errors: mapped.errors } : {}),
    };
    // Thrown errors skip the handlers' @Header, and a problem can echo request details: never cache.
    res.setHeader(HttpHeader.CacheControl, CacheDirective.NoStore);
    for (const [name, value] of Object.entries(mapped.headers ?? {})) res.setHeader(name, value);
    res.status(mapped.status).type(MediaType.ProblemJson).json(body);
  }
}
