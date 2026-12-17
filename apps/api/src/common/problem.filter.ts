import { type ArgumentsHost, Catch, type ExceptionFilter } from '@nestjs/common';
import type { Problem } from '@pms/contracts';
import type { Request, Response } from 'express';
import { STATUS_CODES } from 'node:http';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Prisma } from '../generated/prisma/client.js';
import { databaseCode, mapError } from './error-mapping.js';
import { requestId as newRequestId } from './logging.js';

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
      const path = (req.originalUrl ?? req.url).split('?')[0];
      this.logger.warn(
        {
          req: { id: requestId, method: req.method, path },
          ip: req.ip,
          errorCode: mapped.errorCode,
        },
        'request rejected before routing',
      );
    }

    if (mapped.status >= 500) {
      const level = mapped.errorCode === 'internal_error' ? 'error' : 'warn';
      this.logger[level](
        { errorCode: mapped.errorCode, err: describe(exception) },
        'request failed',
      );
    }
    res.locals['errorCode'] = mapped.errorCode; // picked up by the request log line
    if (res.headersSent) return;

    const body: Problem = {
      type: 'about:blank',
      title: STATUS_CODES[mapped.status] ?? 'Error',
      status: mapped.status,
      ...(mapped.detail ? { detail: mapped.detail } : {}),
      instance: (req.originalUrl ?? req.url).split('?')[0] ?? '/',
      errorCode: mapped.errorCode,
      requestId,
      ...(mapped.errors ? { errors: mapped.errors } : {}),
    };
    for (const [name, value] of Object.entries(mapped.headers ?? {})) res.setHeader(name, value);
    res.status(mapped.status).type('application/problem+json').json(body);
  }
}
