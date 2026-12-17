import { HttpException, HttpStatus } from '@nestjs/common';
import type { ErrorCode, FieldError } from '@pms/contracts';

/** An HTTP error with a stable errorCode; the problem+json filter renders it. */
export class ProblemException extends HttpException {
  constructor(
    status: HttpStatus,
    override readonly errorCode: ErrorCode,
    readonly detail?: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(detail ?? errorCode, status, { errorCode });
  }
}

/** What the filter needs to answer one failed request. */
export interface MappedError {
  status: HttpStatus;
  errorCode: ErrorCode;
  detail?: string;
  errors?: FieldError[];
  headers?: Record<string, string>;
}
