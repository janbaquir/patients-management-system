import { HttpException } from '@nestjs/common';
import type { ErrorCode, FieldError } from '@pms/contracts';

/** An HTTP error with a stable errorCode; the problem+json filter renders it. */
export class ProblemException extends HttpException {
  constructor(
    status: number,
    override readonly errorCode: ErrorCode,
    readonly detail?: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(detail ?? errorCode, status, { errorCode });
  }
}

/** What the filter needs to answer one failed request. */
export interface MappedError {
  status: number;
  errorCode: ErrorCode;
  detail?: string;
  errors?: FieldError[];
  headers?: Record<string, string>;
}
