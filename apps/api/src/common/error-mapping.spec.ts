import { BadRequestException, HttpStatus, NotFoundException } from '@nestjs/common';
import { ErrorCode, HttpHeader } from '@pms/contracts';
import { PgSqlState, PrismaErrorCode } from '../database/database-errors.js';
import { Prisma } from '../generated/prisma/client.js';
import { mapError, RetryAfterSeconds, transientKind } from './error-mapping.js';
import { ProblemException } from './problem.js';
import { SchemaValidationException } from './validation.js';

/** A Prisma 7 error shaped like the driver adapter's: the SQLSTATE sits in meta.driverAdapterError. */
function prismaError(code: PrismaErrorCode, originalCode?: string) {
  return new Prisma.PrismaClientKnownRequestError(`Prisma ${code}`, {
    code,
    clientVersion: '7.10.1',
    meta: originalCode
      ? { driverAdapterError: { cause: { kind: 'postgres', originalCode } } }
      : undefined,
  });
}

describe('mapError', () => {
  it.each([
    [
      'P2002 unique email',
      prismaError(PrismaErrorCode.UniqueConstraintFailed),
      HttpStatus.CONFLICT,
      ErrorCode.EmailTaken,
    ],
    [
      'P2025 not found',
      prismaError(PrismaErrorCode.RecordNotFound),
      HttpStatus.NOT_FOUND,
      ErrorCode.NotFound,
    ],
    [
      'P2003 foreign key',
      prismaError(PrismaErrorCode.ForeignKeyConstraintFailed),
      HttpStatus.CONFLICT,
      ErrorCode.Conflict,
    ],
    [
      'P2039 CHECK violation (23514)',
      prismaError(PrismaErrorCode.DriverAdapterError, PgSqlState.CheckViolation),
      HttpStatus.BAD_REQUEST,
      ErrorCode.ConstraintViolation,
    ],
    [
      'P2039 statement timeout (57014)',
      prismaError(PrismaErrorCode.DriverAdapterError, PgSqlState.QueryCanceled),
      HttpStatus.SERVICE_UNAVAILABLE,
      ErrorCode.DependencyTimeout,
    ],
    [
      'P2039 admin shutdown (57P01)',
      prismaError(PrismaErrorCode.DriverAdapterError, PgSqlState.AdminShutdown),
      HttpStatus.SERVICE_UNAVAILABLE,
      ErrorCode.DependencyUnavailable,
    ],
    [
      'P1001 unreachable',
      prismaError(PrismaErrorCode.CannotReachDatabase),
      HttpStatus.SERVICE_UNAVAILABLE,
      ErrorCode.DependencyUnavailable,
    ],
    [
      'P2037 too many connections',
      prismaError(PrismaErrorCode.TooManyConnections),
      HttpStatus.SERVICE_UNAVAILABLE,
      ErrorCode.DependencyUnavailable,
    ],
    [
      'code-less pool timeout',
      new Error('timeout exceeded when trying to connect'),
      HttpStatus.SERVICE_UNAVAILABLE,
      ErrorCode.DependencyUnavailable,
    ],
    [
      'code-less dropped connection',
      new Error('Connection terminated unexpectedly'),
      HttpStatus.SERVICE_UNAVAILABLE,
      ErrorCode.DependencyUnavailable,
    ],
    [
      'an unknown P2039',
      prismaError(PrismaErrorCode.DriverAdapterError, '42P01'),
      HttpStatus.INTERNAL_SERVER_ERROR,
      ErrorCode.InternalError,
    ],
    ['a plain Error', new Error('boom'), HttpStatus.INTERNAL_SERVER_ERROR, ErrorCode.InternalError],
    ['a thrown string', 'boom', HttpStatus.INTERNAL_SERVER_ERROR, ErrorCode.InternalError],
    [
      'a Nest 404',
      new NotFoundException('Cannot GET /nope'),
      HttpStatus.NOT_FOUND,
      ErrorCode.NotFound,
    ],
    ['a Nest 400', new BadRequestException(), HttpStatus.BAD_REQUEST, ErrorCode.BadRequest],
  ])('%s → %i %s', (_name, error, status, errorCode) => {
    expect(mapError(error)).toMatchObject({ status, errorCode });
  });

  it('adds Retry-After to the transient 503s', () => {
    const timeout = prismaError(PrismaErrorCode.DriverAdapterError, PgSqlState.QueryCanceled);
    expect(mapError(timeout).headers).toEqual({
      [HttpHeader.RetryAfter]: String(RetryAfterSeconds.DependencyTimeout),
    });
    expect(mapError(prismaError(PrismaErrorCode.CannotReachDatabase)).headers).toEqual({
      [HttpHeader.RetryAfter]: String(RetryAfterSeconds.DependencyUnavailable),
    });
  });

  it('never echoes the conflicting value or a raw message', () => {
    const err = prismaError(PrismaErrorCode.UniqueConstraintFailed);
    err.message = 'Unique constraint failed: jane@example.com';
    expect(JSON.stringify(mapError(err))).not.toContain('jane@example.com');
    expect(mapError(new Error('secret internals')).detail).not.toContain('secret');
  });

  it('keeps field errors from validation', () => {
    const errors = [{ field: 'email', message: 'Invalid email' }];
    expect(mapError(new SchemaValidationException(errors))).toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      errorCode: ErrorCode.ValidationFailed,
      errors,
    });
  });

  it('passes a ProblemException through with its headers', () => {
    const headers = { [HttpHeader.WwwAuthenticate]: 'Bearer' };
    const err = new ProblemException(
      HttpStatus.UNAUTHORIZED,
      ErrorCode.TokenExpired,
      'Session expired',
      headers,
    );
    expect(mapError(err)).toEqual({
      status: HttpStatus.UNAUTHORIZED,
      errorCode: ErrorCode.TokenExpired,
      detail: 'Session expired',
      headers,
    });
  });

  // Shaped like body-parser's http-errors object for invalid JSON (its message quotes the body).
  const parseError = () =>
    Object.assign(new SyntaxError('Unexpected token } in JSON: {"password":"hunter2",}'), {
      status: HttpStatus.BAD_REQUEST,
      type: 'entity.parse.failed',
      expose: true,
    });

  it('maps a body-parser JSON error to 400 bad_request', () => {
    expect(mapError(parseError())).toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      errorCode: ErrorCode.BadRequest,
    });
  });

  it('never echoes the body, even when Nest wraps the parser error', () => {
    const parser = parseError();
    const wrapped = new BadRequestException(parser.message, { cause: parser });
    const mapped = mapError(wrapped);
    expect(mapped).toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      errorCode: ErrorCode.BadRequest,
      detail: 'The request body is not valid JSON.',
    });
    expect(JSON.stringify(mapped)).not.toContain('hunter2');
  });

  it('turns a Postgres data exception (class 22, e.g. NUL in text) into a 400, not a 500', () => {
    const nul = prismaError(PrismaErrorCode.DriverAdapterError, '22021');
    expect(mapError(nul)).toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      errorCode: ErrorCode.BadRequest,
    });
    expect(transientKind(nul)).toBeUndefined();
  });
});

describe('transientKind', () => {
  it('ignores domain errors, so the breaker never counts them', () => {
    expect(transientKind(prismaError(PrismaErrorCode.UniqueConstraintFailed))).toBeUndefined();
    expect(transientKind(prismaError(PrismaErrorCode.RecordNotFound))).toBeUndefined();
    expect(
      transientKind(prismaError(PrismaErrorCode.DriverAdapterError, PgSqlState.CheckViolation)),
    ).toBeUndefined();
  });
});
