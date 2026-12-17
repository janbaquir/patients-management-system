export const ERROR_CODES = [
  'validation_failed',
  'bad_request',
  'invalid_credentials',
  'missing_credentials',
  'invalid_token',
  'token_expired',
  'forbidden',
  'not_found',
  'email_taken',
  'conflict',
  'constraint_violation',
  'version_conflict',
  'rate_limited',
  'dependency_timeout',
  'dependency_unavailable',
  'internal_error',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface FieldError {
  field: string;
  message: string;
}

/** RFC 9457 problem details, as every API error is returned (application/problem+json). */
export interface Problem {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance: string;
  errorCode: ErrorCode;
  requestId: string;
  errors?: FieldError[];
}
