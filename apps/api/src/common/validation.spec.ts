import { HttpStatus, StandardSchemaValidationPipe } from '@nestjs/common';
import { z } from 'zod';
import { SchemaValidationException, validationExceptionFactory } from './validation.js';

const pipe = new StandardSchemaValidationPipe({ exceptionFactory: validationExceptionFactory });
const schema = z.strictObject({ a: z.strictObject({ b: z.string() }) });

async function validationErrors(value: unknown) {
  const error: unknown = await pipe
    .transform(value, { type: 'body', metatype: undefined, schema })
    .catch((e: unknown) => e);
  expect(error).toBeInstanceOf(SchemaValidationException);
  return (error as SchemaValidationException).errors;
}

describe('validationExceptionFactory', () => {
  it('joins a nested path into a dotted field name', async () => {
    expect(await validationErrors({ a: { b: 1 } })).toEqual([
      { field: 'a.b', message: expect.any(String) as string },
    ]);
  });

  it('reports a root issue, such as an unknown key, with an empty field', async () => {
    const errors = await validationErrors({ a: { b: 'ok' }, extra: true });
    expect(errors).toHaveLength(1);
    expect(errors[0]?.field).toBe('');
    expect(errors[0]?.message).toMatch(/extra/);
  });

  it('is a 400', () => {
    expect(new SchemaValidationException([]).getStatus()).toBe(HttpStatus.BAD_REQUEST);
  });
});
