import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { mapError, transientKind } from './error-mapping.js';
import { ProblemException } from './problem.js';
import { SchemaValidationException } from './validation.js';

/** A Prisma 7 error shaped like the driver adapter's: the SQLSTATE sits in meta.driverAdapterError. */
function prismaError(code: string, originalCode?: string) {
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
    ['P2002 unique email', prismaError('P2002'), 409, 'email_taken'],
    ['P2025 not found', prismaError('P2025'), 404, 'not_found'],
    ['P2003 foreign key', prismaError('P2003'), 409, 'conflict'],
    ['P2039 CHECK violation (23514)', prismaError('P2039', '23514'), 400, 'constraint_violation'],
    ['P2039 statement timeout (57014)', prismaError('P2039', '57014'), 503, 'dependency_timeout'],
    ['P2039 admin shutdown (57P01)', prismaError('P2039', '57P01'), 503, 'dependency_unavailable'],
    ['P1001 unreachable', prismaError('P1001'), 503, 'dependency_unavailable'],
    ['P2037 too many connections', prismaError('P2037'), 503, 'dependency_unavailable'],
    [
      'code-less pool timeout',
      new Error('timeout exceeded when trying to connect'),
      503,
      'dependency_unavailable',
    ],
    [
      'code-less dropped connection',
      new Error('Connection terminated unexpectedly'),
      503,
      'dependency_unavailable',
    ],
    ['an unknown P2039', prismaError('P2039', '42P01'), 500, 'internal_error'],
    ['a plain Error', new Error('boom'), 500, 'internal_error'],
    ['a thrown string', 'boom', 500, 'internal_error'],
    ['a Nest 404', new NotFoundException('Cannot GET /nope'), 404, 'not_found'],
    ['a Nest 400', new BadRequestException(), 400, 'bad_request'],
  ])('%s → %i %s', (_name, error, status, errorCode) => {
    expect(mapError(error)).toMatchObject({ status, errorCode });
  });

  it('adds Retry-After to the transient 503s', () => {
    expect(mapError(prismaError('P2039', '57014')).headers).toEqual({ 'Retry-After': '1' });
    expect(mapError(prismaError('P1001')).headers).toEqual({ 'Retry-After': '2' });
  });

  it('never echoes the conflicting value or a raw message', () => {
    const err = prismaError('P2002');
    err.message = 'Unique constraint failed: jane@example.com';
    expect(JSON.stringify(mapError(err))).not.toContain('jane@example.com');
    expect(mapError(new Error('secret internals')).detail).not.toContain('secret');
  });

  it('keeps field errors from validation', () => {
    const errors = [{ field: 'email', message: 'Invalid email' }];
    expect(mapError(new SchemaValidationException(errors))).toMatchObject({
      status: 400,
      errorCode: 'validation_failed',
      errors,
    });
  });

  it('passes a ProblemException through with its headers', () => {
    const err = new ProblemException(401, 'token_expired', 'Session expired', {
      'WWW-Authenticate': 'Bearer',
    });
    expect(mapError(err)).toEqual({
      status: 401,
      errorCode: 'token_expired',
      detail: 'Session expired',
      headers: { 'WWW-Authenticate': 'Bearer' },
    });
  });

  it('maps a body-parser JSON error to 400 bad_request', () => {
    const err = Object.assign(new SyntaxError('Unexpected token'), {
      status: 400,
      type: 'entity.parse.failed',
      expose: true,
    });
    expect(mapError(err)).toMatchObject({ status: 400, errorCode: 'bad_request' });
  });
});

describe('transientKind', () => {
  it('ignores domain errors, so the breaker never counts them', () => {
    expect(transientKind(prismaError('P2002'))).toBeUndefined();
    expect(transientKind(prismaError('P2025'))).toBeUndefined();
    expect(transientKind(prismaError('P2039', '23514'))).toBeUndefined();
  });
});
