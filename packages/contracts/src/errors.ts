import { z } from 'zod';

/** Every errorCode the API (and later the BFF) can return in a problem+json body. */
export enum ErrorCode {
  ValidationFailed = 'validation_failed',
  BadRequest = 'bad_request',
  InvalidCredentials = 'invalid_credentials',
  MissingCredentials = 'missing_credentials',
  InvalidToken = 'invalid_token',
  TokenExpired = 'token_expired',
  Forbidden = 'forbidden',
  NotFound = 'not_found',
  EmailTaken = 'email_taken',
  Conflict = 'conflict',
  ConstraintViolation = 'constraint_violation',
  VersionConflict = 'version_conflict',
  RateLimited = 'rate_limited',
  DependencyTimeout = 'dependency_timeout',
  DependencyUnavailable = 'dependency_unavailable',
  InternalError = 'internal_error',
  // Raised by the web BFF, not the API:
  UpstreamUnavailable = 'upstream_unavailable',
  UpstreamTimeout = 'upstream_timeout',
  CrossSiteRequest = 'cross_site_request',
  UnsupportedMediaType = 'unsupported_media_type',
  PayloadTooLarge = 'payload_too_large',
}
export const ERROR_CODES: readonly ErrorCode[] = Object.values(ErrorCode);

/** Field messages the API and every web form share, so the same mistake reads the same everywhere. */
export enum ValidationMessage {
  Required = 'Required',
  InvalidEmail = 'Enter a valid email',
}

/** RFC 9457: "about:blank" means the HTTP status title is the whole explanation of the type. */
export enum ProblemType {
  AboutBlank = 'about:blank',
}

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

/** Parses a problem+json body (the web client validates every error it shows). */
export const ProblemBody = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string().optional(),
  instance: z.string(),
  errorCode: z.enum(ErrorCode),
  requestId: z.string(),
  errors: z.array(z.object({ field: z.string(), message: z.string() })).optional(),
});
