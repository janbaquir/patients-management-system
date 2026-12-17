import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { LoggerModule, type Params } from 'nestjs-pino';
import { ApiPath, HttpHeader, PatientInput } from '@pms/contracts';
import { type Env, LogLevel, NodeEnv } from '../config/env.js';

/** Accepted incoming request ids: UUIDs and similar opaque tokens, nothing that could inject into logs. */
const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

/** The res.locals key the problem filter sets so the request log line carries the errorCode. */
export const ERROR_CODE_LOCAL = 'errorCode';

/** Health probes run every few seconds; logging them would drown the real traffic. */
const UNLOGGED_PATHS = new Set<string>([ApiPath.HealthLive, ApiPath.HealthReady]);

/** Secrets plus every patient field, redacted wherever they appear in a log object. */
const REDACTED_FIELDS = [
  'password',
  'passwordHash',
  'token',
  ...Object.keys(PatientInput.shape), // a new patient field is redacted without a change here
];
const REDACTED_HEADERS = [HttpHeader.Authorization, HttpHeader.Cookie] as const;

/** Reuses a well-formed incoming x-request-id (from NGINX or the BFF) or makes one, and echoes it. */
export function requestId(req: IncomingMessage, res: ServerResponse): string {
  const incoming = req.headers[HttpHeader.RequestId];
  const id = typeof incoming === 'string' && REQUEST_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader(HttpHeader.RequestId, id);
  return id;
}

/** The path of a URL, without the query string (it can hold search terms, which are personal data). */
export const pathOnly = (url: string | undefined) => (url ?? '').split('?')[0] ?? '';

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
        autoLogging: { ignore: (req) => UNLOGGED_PATHS.has(pathOnly(req.url)) },
        customLogLevel: (_req, res, err) => {
          const status = res.statusCode as HttpStatus;
          if (err || status >= HttpStatus.INTERNAL_SERVER_ERROR) return LogLevel.Error;
          return status >= HttpStatus.BAD_REQUEST ? LogLevel.Warn : LogLevel.Info;
        },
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
            ? { errorCode: (res as Response).locals?.[ERROR_CODE_LOCAL] as unknown }
            : { ip: (req as Request).ip },
        redact: {
          paths: [
            ...REDACTED_HEADERS.map((h) => `req.headers.${h}`),
            ...REDACTED_FIELDS.map((f) => `*.${f}`),
          ],
          censor: '[redacted]',
        },
        transport:
          config.get('NODE_ENV', { infer: true }) === NodeEnv.Development && process.stdout.isTTY
            ? { target: 'pino-pretty', options: { singleLine: true } }
            : undefined,
      },
    }),
  });
