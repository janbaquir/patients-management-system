/**
 * Prisma 7 error codes the API reacts to. With a driver adapter, any Postgres error Prisma has no
 * name for arrives as DriverAdapterError (P2039) with the SQLSTATE in meta.driverAdapterError.
 */
export enum PrismaErrorCode {
  CannotReachDatabase = 'P1001',
  OperationTimedOut = 'P1008',
  ServerClosedConnection = 'P1017',
  UniqueConstraintFailed = 'P2002',
  ForeignKeyConstraintFailed = 'P2003',
  RecordNotFound = 'P2025',
  TransactionApiError = 'P2028',
  TooManyConnections = 'P2037',
  DriverAdapterError = 'P2039',
}

/** Postgres SQLSTATEs the API maps (https://www.postgresql.org/docs/current/errcodes-appendix.html). */
export enum PgSqlState {
  CheckViolation = '23514',
  QueryCanceled = '57014', // statement_timeout
  AdminShutdown = '57P01',
  CrashShutdown = '57P02',
  CannotConnectNow = '57P03',
}

/** SQLSTATE class 22, "data exception": bad input such as NUL in text or a value out of range. */
export const PG_DATA_EXCEPTION_CLASS = '22';

/** pg and pg-pool throw these without a code; Prisma passes them through unwrapped. */
export const POOL_ERROR_PREFIXES = [
  'timeout exceeded when trying to connect',
  'Connection terminated',
] as const;
