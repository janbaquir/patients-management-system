import { BadRequestException } from '@nestjs/common';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { FieldError } from '@pms/contracts';

/** A 400 that carries one entry per invalid field; the problem+json filter turns it into `errors[]`. */
export class SchemaValidationException extends BadRequestException {
  constructor(readonly errors: FieldError[]) {
    super({ message: 'Validation failed', errors });
  }
}

/** Maps Standard Schema issues to `{ field, message }`; root issues (e.g. an unknown key) get field "". */
export function toFieldErrors(issues: readonly StandardSchemaV1.Issue[]): FieldError[] {
  return issues.map((issue) => ({
    field: (issue.path ?? [])
      .map((p) => (typeof p === 'object' ? String(p.key) : String(p)))
      .join('.'),
    message: issue.message,
  }));
}

export const validationExceptionFactory = (issues: readonly StandardSchemaV1.Issue[]) =>
  new SchemaValidationException(toFieldErrors(issues));
