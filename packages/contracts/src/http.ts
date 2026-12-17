/** API routes, exactly as the brief names them (no /api prefix on the API itself). */
export enum ApiPath {
  Login = '/auth/login',
  Patients = '/patients',
  HealthLive = '/health/live',
  HealthReady = '/health/ready',
}

/** Header names the API and the BFF read or write (lowercase: HTTP header names are case-insensitive). */
/**
 * A request id worth reusing from an incoming x-request-id (NGINX's hex id, a UUID): opaque
 * tokens only, nothing that could inject into logs.
 */
export const REQUEST_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

export enum HttpHeader {
  Accept = 'accept',
  Authorization = 'authorization',
  CacheControl = 'cache-control',
  ContentLength = 'content-length',
  ContentType = 'content-type',
  Cookie = 'cookie',
  ETag = 'etag',
  IfMatch = 'if-match',
  Origin = 'origin',
  SecFetchSite = 'sec-fetch-site',
  ForwardedFor = 'x-forwarded-for',
  Location = 'location',
  RequestId = 'x-request-id',
  RetryAfter = 'retry-after',
  WwwAuthenticate = 'www-authenticate',
}

export enum MediaType {
  Json = 'application/json',
  ProblemJson = 'application/problem+json',
}

export enum CacheDirective {
  NoStore = 'no-store',
}

export enum HealthStatus {
  Ok = 'ok',
}

/** Authorization schemes: "Bearer <token>". */
export enum AuthScheme {
  Bearer = 'Bearer',
}

/** The path of one patient, e.g. for a Location header. */
export const patientPath = (id: string) => `${ApiPath.Patients}/${id}`;
