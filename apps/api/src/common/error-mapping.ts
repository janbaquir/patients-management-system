import { HttpException } from '@nestjs/common';
import type { ErrorCode } from '@pms/contracts';
import { TaskCancelledError } from 'cockatiel';
import { Prisma } from '../generated/prisma/client.js';
import type { MappedError } from './problem.js';
import { CircuitOpenError, InjectedFailureError } from './resilience-errors.js';
import { ProblemException } from './problem.js';
import { SchemaValidationException } from './validation.js';

/** Prisma codes for a database that is down, unreachable, out of connections or stuck. */
const UNAVAILABLE_PRISMA_CODES = new Set(['P1001', 'P1008', 'P1017', 'P2028', 'P2037']);
/** Postgres codes (inside P2039): admin shutdown, crash shutdown, cannot connect now. */
const UNAVAILABLE_PG_CODES = new Set(['57P01', '57P02', '57P03']);
/** pg and pg-pool throw these without a code; Prisma passes them through unwrapped. */
const POOL_MESSAGES = ['timeout exceeded when trying to connect', 'Connection terminated'];

/** The Postgres SQLSTATE behind a Prisma 7 driver-adapter error, if any. */
export function databaseCode(err: Prisma.PrismaClientKnownRequestError): string | undefined {
  const meta = err.meta as
    { driverAdapterError?: { cause?: { originalCode?: unknown } } } | undefined;
  const code = meta?.driverAdapterError?.cause?.originalCode;
  return typeof code === 'string' ? code : undefined;
}

/**
 * Transient database failures: the ones that become 503s and that the circuit breaker counts.
 * Domain errors (duplicate email, not found, CHECK violations) are never transient.
 */
export function transientKind(err: unknown): 'timeout' | 'unavailable' | undefined {
  if (err instanceof TaskCancelledError) return 'timeout'; // the policy's own timeout
  if (err instanceof InjectedFailureError) return 'unavailable'; // simulated fault
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (UNAVAILABLE_PRISMA_CODES.has(err.code)) return 'unavailable';
    if (err.code !== 'P2039') return undefined;
    const code = databaseCode(err);
    if (code === '57014') return 'timeout';
    return code && UNAVAILABLE_PG_CODES.has(code) ? 'unavailable' : undefined;
  }
  if (err instanceof Prisma.PrismaClientInitializationError) return 'unavailable';
  if (err instanceof Error && POOL_MESSAGES.some((m) => err.message.startsWith(m))) {
    return 'unavailable';
  }
  return undefined;
}

export function codeForStatus(status: number): ErrorCode {
  switch (status) {
    case 401:
      return 'invalid_token';
    case 403:
      return 'forbidden';
    case 404:
      return 'not_found';
    case 409:
      return 'conflict';
    case 412:
      return 'version_conflict';
    case 429:
      return 'rate_limited';
    case 503:
      return 'dependency_unavailable';
    default:
      return status >= 500 ? 'internal_error' : 'bad_request';
  }
}

function httpDetail(err: HttpException): string | undefined {
  const body = err.getResponse();
  if (typeof body === 'string') return body;
  const message = (body as { message?: unknown }).message;
  return typeof message === 'string' ? message : undefined;
}

/** Errors from Express's body parser (http-errors): malformed JSON, body too large, and so on. */
function bodyParserError(err: unknown): { status: number; type: string } | undefined {
  if (!(err instanceof Error)) return undefined;
  const { status, type, expose } = err as Error & {
    status?: unknown;
    type?: unknown;
    expose?: unknown;
  };
  return typeof status === 'number' && typeof type === 'string' && expose === true
    ? { status, type }
    : undefined;
}

/** The one table that turns any thrown value into an HTTP status, errorCode and safe detail. */
export function mapError(err: unknown): MappedError {
  if (err instanceof SchemaValidationException) {
    return {
      status: 400,
      errorCode: 'validation_failed',
      detail: 'Some fields are invalid.',
      errors: err.errors,
    };
  }
  if (err instanceof ProblemException) {
    return {
      status: err.getStatus(),
      errorCode: err.errorCode,
      detail: err.detail,
      headers: err.headers,
    };
  }
  if (err instanceof HttpException) {
    const status = err.getStatus();
    return {
      status,
      errorCode: codeForStatus(status),
      // Nest's own 404 message repeats the URL, query string included; keep that out of the body.
      detail: status < 500 && status !== 404 ? httpDetail(err) : undefined,
    };
  }
  const parser = bodyParserError(err);
  if (parser) {
    return {
      status: parser.status,
      errorCode: 'bad_request',
      detail:
        parser.type === 'entity.parse.failed' ? 'The request body is not valid JSON.' : undefined,
    };
  }

  if (err instanceof CircuitOpenError) {
    return {
      status: 503,
      errorCode: 'dependency_unavailable',
      detail: 'The database is failing; requests are paused briefly. Please try again shortly.',
      headers: { 'Retry-After': String(err.retryAfterSeconds) },
    };
  }

  const transient = transientKind(err);
  if (transient === 'timeout') {
    return {
      status: 503,
      errorCode: 'dependency_timeout',
      detail: 'The database took too long to respond. Please try again.',
      headers: { 'Retry-After': '1' },
    };
  }
  if (transient === 'unavailable') {
    return {
      status: 503,
      errorCode: 'dependency_unavailable',
      detail: 'The database is unavailable. Please try again shortly.',
      headers: { 'Retry-After': '2' },
    };
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    // Match on the code only: never echo the conflicting value or log `meta` (it can hold the row).
    switch (err.code) {
      case 'P2002':
        return {
          status: 409,
          errorCode: 'email_taken',
          detail: 'A patient with this email already exists.',
        };
      case 'P2025':
        return { status: 404, errorCode: 'not_found', detail: 'Patient not found.' };
      case 'P2003':
        return { status: 409, errorCode: 'conflict', detail: 'The record is still referenced.' };
      case 'P2039':
        if (databaseCode(err) === '23514') {
          return {
            status: 400,
            errorCode: 'constraint_violation',
            detail: 'The data breaks a database rule.',
          };
        }
    }
  }
  return {
    status: 500,
    errorCode: 'internal_error',
    detail: 'Something went wrong on our side. Quote the request id if you report it.',
  };
}
