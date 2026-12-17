import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { LoggerModule, type Params } from 'nestjs-pino';
import type { Env } from '../config/env.js';

const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

/** Reuses a well-formed incoming x-request-id (from NGINX or the BFF) or makes one, and echoes it. */
export function requestId(req: IncomingMessage, res: ServerResponse): string {
  const incoming = req.headers['x-request-id'];
  const id = typeof incoming === 'string' && REQUEST_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader('x-request-id', id);
  return id;
}

const pathOnly = (url: string | undefined) => (url ?? '').split('?')[0] ?? '';

/**
 * One JSON line per request: method, path (never the query: it can hold search terms), status,
 * duration, client IP, request id and errorCode. No bodies, headers or patient fields.
 */
// A function, not a constant: @InjectPinoLogger tokens must exist before forRootAsync runs.
export const loggingModule = () =>
  LoggerModule.forRootAsync({
    inject: [ConfigService],
    useFactory: (config: ConfigService<Env, true>): Params => ({
      assignResponse: true, // the request line also carries userId and role after authentication
      pinoHttp: {
        level: config.get('LOG_LEVEL', { infer: true }),
        genReqId: requestId,
        autoLogging: { ignore: (req) => pathOnly(req.url).startsWith('/health') },
        customLogLevel: (_req, res, err) =>
          err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
        serializers: {
          req: (req: { id: unknown; method: string; url: string }) => ({
            id: req.id,
            method: req.method,
            path: pathOnly(req.url),
          }),
          res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
        },
        // Called at the start (ip) and again at the end (errorCode); returning each once avoids duplicate keys.
        customProps: (req, res) =>
          res.writableEnded
            ? { errorCode: (res as Response).locals?.['errorCode'] as unknown }
            : { ip: (req as Request).ip },
        redact: {
          paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            '*.password',
            '*.passwordHash',
            '*.token',
            '*.email',
            '*.firstName',
            '*.lastName',
            '*.phoneNumber',
            '*.dob',
          ],
          censor: '[redacted]',
        },
        transport:
          config.get('NODE_ENV', { infer: true }) === 'development' && process.stdout.isTTY
            ? { target: 'pino-pretty', options: { singleLine: true } }
            : undefined,
      },
    }),
  });
