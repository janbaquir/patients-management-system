import { HttpException, HttpStatus } from '@nestjs/common';
import { ErrorCode, HttpHeader } from '@pms/contracts';
import { TaskCancelledError } from 'cockatiel';
import {
  PG_DATA_EXCEPTION_CLASS,
  PgSqlState,
  POOL_ERROR_PREFIXES,
  PrismaErrorCode,
} from '../database/database-errors.js';
import { Prisma } from '../generated/prisma/client.js';
import { type MappedError, ProblemException } from './problem.js';
import { CircuitOpenError, InjectedFailureError } from './resilience-errors.js';
import { SchemaValidationException } from './validation.js';

/** Retry-After for the two transient 503s: a timeout can retry sooner than an outage. */
export enum RetryAfterSeconds {
  DependencyTimeout = 1,
  DependencyUnavailable = 2,
}

export enum TransientKind {
  Timeout = 'timeout',
  Unavailable = 'unavailable',
}

/** body-parser's http-errors `type` for a body that is not valid JSON. */
enum BodyParserErrorType {
  ParseFailed = 'entity.parse.failed',
}

const UNAVAILABLE_PRISMA_CODES = new Set<string>([
  PrismaErrorCode.CannotReachDatabase,
  PrismaErrorCode.OperationTimedOut,
  PrismaErrorCode.ServerClosedConnection,
  PrismaErrorCode.TransactionApiError,
  PrismaErrorCode.TooManyConnections,
]);
const UNAVAILABLE_PG_STATES = new Set<string>([
  PgSqlState.AdminShutdown,
  PgSqlState.CrashShutdown,
  PgSqlState.CannotConnectNow,
]);

const retryAfter = (seconds: number) => ({ [HttpHeader.RetryAfter]: String(seconds) });

/**
 * The Postgres SQLSTATE behind a Prisma 7 driver-adapter error, if any. Typed as PgSqlState so it
 * compares with the enum; it can be any SQLSTATE, which is why the class check uses startsWith.
 */
export function databaseCode(err: Prisma.PrismaClientKnownRequestError): PgSqlState | undefined {
  const meta = err.meta as
    { driverAdapterError?: { cause?: { originalCode?: unknown } } } | undefined;
  const code = meta?.driverAdapterError?.cause?.originalCode;
  return typeof code === 'string' ? (code as PgSqlState) : undefined;
}

/**
 * Transient database failures: the ones that become 503s and that the circuit breaker counts.
 * Domain errors (duplicate email, not found, CHECK violations) are never transient.
 */
export function transientKind(err: unknown): TransientKind | undefined {
  if (err instanceof TaskCancelledError) return TransientKind.Timeout; // the policy's own timeout
  if (err instanceof InjectedFailureError) return TransientKind.Unavailable; // simulated fault
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (UNAVAILABLE_PRISMA_CODES.has(err.code)) return TransientKind.Unavailable;
    if ((err.code as PrismaErrorCode) !== PrismaErrorCode.DriverAdapterError) return undefined;
    const code = databaseCode(err);
    if (code === PgSqlState.QueryCanceled) return TransientKind.Timeout;
    return code && UNAVAILABLE_PG_STATES.has(code) ? TransientKind.Unavailable : undefined;
  }
  if (err instanceof Prisma.PrismaClientInitializationError) return TransientKind.Unavailable;
  if (err instanceof Error && POOL_ERROR_PREFIXES.some((p) => err.message.startsWith(p))) {
    return TransientKind.Unavailable;
  }
  return undefined;
}

export function codeForStatus(status: HttpStatus): ErrorCode {
  switch (status) {
    case HttpStatus.UNAUTHORIZED:
      return ErrorCode.InvalidToken;
    case HttpStatus.FORBIDDEN:
      return ErrorCode.Forbidden;
    case HttpStatus.NOT_FOUND:
      return ErrorCode.NotFound;
    case HttpStatus.CONFLICT:
      return ErrorCode.Conflict;
    case HttpStatus.PRECONDITION_FAILED:
      return ErrorCode.VersionConflict;
    case HttpStatus.TOO_MANY_REQUESTS:
      return ErrorCode.RateLimited;
    case HttpStatus.SERVICE_UNAVAILABLE:
      return ErrorCode.DependencyUnavailable;
    default:
      return status >= HttpStatus.INTERNAL_SERVER_ERROR
        ? ErrorCode.InternalError
        : ErrorCode.BadRequest;
  }
}

/** Errors from Express's body parser (http-errors): malformed JSON, body too large, and so on. */
function bodyParserError(
  err: unknown,
): { status: HttpStatus; type: BodyParserErrorType } | undefined {
  if (!(err instanceof Error)) return undefined;
  const { status, type, expose } = err as Error & {
    status?: unknown;
    type?: unknown;
    expose?: unknown;
  };
  return typeof status === 'number' && typeof type === 'string' && expose === true
    ? { status: status as HttpStatus, type: type as BodyParserErrorType }
    : undefined;
}

/**
 * The detail of an HttpException we raised ourselves. Nest's own messages are not used: its 404
 * repeats the URL (query string included) and a JSON parse error quotes the request body.
 */
function httpDetail(err: HttpException): string | undefined {
  const body = err.getResponse();
  if (typeof body === 'string') return body;
  const message = (body as { message?: unknown }).message;
  return typeof message === 'string' ? message : undefined;
}

/** The one table that turns any thrown value into an HTTP status, errorCode and safe detail. */
export function mapError(err: unknown): MappedError {
  if (err instanceof SchemaValidationException) {
    return {
      status: HttpStatus.BAD_REQUEST,
      errorCode: ErrorCode.ValidationFailed,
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
  // Nest wraps body-parser failures in a BadRequestException whose message quotes the body.
  const parser =
    bodyParserError(err) ?? (err instanceof HttpException ? bodyParserError(err.cause) : undefined);
  if (parser) {
    return {
      status: parser.status,
      errorCode: ErrorCode.BadRequest,
      detail:
        parser.type === BodyParserErrorType.ParseFailed
          ? 'The request body is not valid JSON.'
          : 'The request body could not be read.',
    };
  }
  if (err instanceof HttpException) {
    const status = err.getStatus() as HttpStatus;
    return {
      status,
      errorCode: codeForStatus(status),
      detail:
        status < HttpStatus.INTERNAL_SERVER_ERROR && status !== HttpStatus.NOT_FOUND
          ? httpDetail(err)
          : undefined,
    };
  }
  if (err instanceof CircuitOpenError) {
    return {
      status: HttpStatus.SERVICE_UNAVAILABLE,
      errorCode: ErrorCode.DependencyUnavailable,
      detail: 'The database is failing; requests are paused briefly. Please try again shortly.',
      headers: retryAfter(err.retryAfterSeconds),
    };
  }

  switch (transientKind(err)) {
    case TransientKind.Timeout:
      return {
        status: HttpStatus.SERVICE_UNAVAILABLE,
        errorCode: ErrorCode.DependencyTimeout,
        detail: 'The database took too long to respond. Please try again.',
        headers: retryAfter(RetryAfterSeconds.DependencyTimeout),
      };
    case TransientKind.Unavailable:
      return {
        status: HttpStatus.SERVICE_UNAVAILABLE,
        errorCode: ErrorCode.DependencyUnavailable,
        detail: 'The database is unavailable. Please try again shortly.',
        headers: retryAfter(RetryAfterSeconds.DependencyUnavailable),
      };
    case undefined:
      break;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    // Match on the code only: never echo the conflicting value or log `meta` (it can hold the row).
    switch (err.code as PrismaErrorCode) {
      case PrismaErrorCode.UniqueConstraintFailed:
        return {
          status: HttpStatus.CONFLICT,
          errorCode: ErrorCode.EmailTaken,
          detail: 'A patient with this email already exists.',
        };
      case PrismaErrorCode.RecordNotFound:
        return {
          status: HttpStatus.NOT_FOUND,
          errorCode: ErrorCode.NotFound,
          detail: 'Patient not found.',
        };
      case PrismaErrorCode.ForeignKeyConstraintFailed:
        return {
          status: HttpStatus.CONFLICT,
          errorCode: ErrorCode.Conflict,
          detail: 'The record is still referenced.',
        };
      case PrismaErrorCode.DriverAdapterError: {
        const code = databaseCode(err);
        if (code === PgSqlState.CheckViolation) {
          return {
            status: HttpStatus.BAD_REQUEST,
            errorCode: ErrorCode.ConstraintViolation,
            detail: 'The data breaks a database rule.',
          };
        }
        // Backstop for bad input validation missed (e.g. NUL in text): a 400, never a 500.
        if (code?.startsWith(PG_DATA_EXCEPTION_CLASS)) {
          return {
            status: HttpStatus.BAD_REQUEST,
            errorCode: ErrorCode.BadRequest,
            detail: 'The request contains a value the database cannot store.',
          };
        }
      }
    }
  }
  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    errorCode: ErrorCode.InternalError,
    detail: 'Something went wrong on our side. Quote the request id if you report it.',
  };
}
