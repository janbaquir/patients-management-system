import { Email } from '@pms/contracts';
import { z } from 'zod';

export enum NodeEnv {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

/** pino's levels, in order of severity. */
export enum LogLevel {
  Fatal = 'fatal',
  Error = 'error',
  Warn = 'warn',
  Info = 'info',
  Debug = 'debug',
  Trace = 'trace',
  Silent = 'silent',
}

/** Units accepted in durations such as JWT_TTL=30m. */
export enum DurationUnit {
  Seconds = 's',
  Minutes = 'm',
  Hours = 'h',
  Days = 'd',
}

export const MS_PER_SECOND = 1000;
const SECONDS_PER: Record<DurationUnit, number> = {
  [DurationUnit.Seconds]: 1,
  [DurationUnit.Minutes]: 60,
  [DurationUnit.Hours]: 60 * 60,
  [DurationUnit.Days]: 24 * 60 * 60,
};
const DURATION = new RegExp(`^(\\d+)([${Object.values(DurationUnit).join('')}])$`);

const MAX_TCP_PORT = 65_535;
const MIN_JWT_SECRET_LENGTH = 32;
/** bcrypt cost: 4 is the library minimum (tests); above 15 a login takes seconds. */
const BCRYPT_COST_RANGE = { min: 4, max: 15 } as const;

const ms = (fallback: number) => z.coerce.number().int().min(0).default(fallback);
/** For timeouts and windows where 0 would silently switch a protection off. */
const positiveMs = (fallback: number) => z.coerce.number().int().min(1).default(fallback);
const count = (fallback: number) => z.coerce.number().int().min(1).default(fallback);
const rate = (fallback: number) => z.coerce.number().min(0).max(1).default(fallback);

const DatabaseUrl = z.string().regex(/^postgres(ql)?:\/\//, 'Must be a postgresql:// URL');
const BcryptCost = z.coerce
  .number()
  .int()
  .min(BCRYPT_COST_RANGE.min)
  .max(BCRYPT_COST_RANGE.max)
  .default(12);
const DbConnectTimeoutMs = positiveMs(2000);

/**
 * Every setting the API reads, validated once at startup so a bad deploy fails fast and loudly.
 * Defaults are the documented values in .env.example.
 */
export const EnvSchema = z
  .object({
    NODE_ENV: z.enum(NodeEnv).default(NodeEnv.Development),
    DATABASE_URL: DatabaseUrl,
    PORT: z.coerce.number().int().min(1).max(MAX_TCP_PORT).default(9301),
    JWT_SECRET: z
      .string()
      .min(MIN_JWT_SECRET_LENGTH, `Must be at least ${MIN_JWT_SECRET_LENGTH} characters`),
    JWT_TTL: z
      .string()
      .regex(DURATION, 'Use a duration such as 30m or 2m')
      .default(`30${DurationUnit.Minutes}`),
    BCRYPT_COST: BcryptCost,
    LOG_LEVEL: z.enum(LogLevel).default(LogLevel.Info),
    TRUST_PROXY: z.coerce.number().int().min(0).default(1),

    // Login rate limit: attempts per window, per client IP.
    LOGIN_RATE_LIMIT: count(5),
    LOGIN_RATE_WINDOW_MS: positiveMs(60_000),

    CHAOS_ENABLED: z.stringbool().default(false),
    CHAOS_FAILURE_RATE: rate(0.08),
    CHAOS_LATENCY_MIN_MS: ms(50),
    CHAOS_LATENCY_MAX_MS: ms(400),
    CHAOS_SPIKE_RATE: rate(0.02),
    CHAOS_SPIKE_MS: ms(4000),
    CHAOS_SEED: z
      .string()
      .optional()
      .transform((s) => (s ? s : undefined)),

    DB_TIMEOUT_MS: positiveMs(3000),
    DB_STATEMENT_TIMEOUT_MS: positiveMs(2500),
    DB_CONNECT_TIMEOUT_MS: DbConnectTimeoutMs,
    DB_TX_MAX_WAIT_MS: positiveMs(2000),
    DB_POOL_MAX: count(10),
    BREAKER_FAILURES: count(5),
    BREAKER_HALF_OPEN_MS: positiveMs(10_000),
    HEALTH_READY_TIMEOUT_MS: positiveMs(1000),
  })
  .refine((e) => e.CHAOS_LATENCY_MIN_MS <= e.CHAOS_LATENCY_MAX_MS, {
    path: ['CHAOS_LATENCY_MAX_MS'],
    message: 'Must be at least CHAOS_LATENCY_MIN_MS',
  })
  .refine((e) => e.DB_STATEMENT_TIMEOUT_MS < e.DB_TIMEOUT_MS, {
    path: ['DB_STATEMENT_TIMEOUT_MS'],
    message: 'Must be below DB_TIMEOUT_MS, so Postgres cancels the query before the API gives up',
  });

export type Env = z.infer<typeof EnvSchema>;

/** What `prisma db seed` needs: the database, the hashing cost and the two demo accounts. */
export const SeedEnvSchema = z.object({
  DATABASE_URL: DatabaseUrl,
  BCRYPT_COST: BcryptCost,
  DB_CONNECT_TIMEOUT_MS: DbConnectTimeoutMs,
  SEED_ADMIN_EMAIL: Email,
  SEED_ADMIN_PASSWORD: z.string().min(1),
  SEED_USER_EMAIL: Email,
  SEED_USER_PASSWORD: z.string().min(1),
});
export type SeedEnv = z.infer<typeof SeedEnvSchema>;

/** "30m" → 1800. JWT_TTL is validated by the schema above, so the format is known. */
export function durationToSeconds(duration: string): number {
  const [, amount, unit] = DURATION.exec(duration) ?? [];
  return Number(amount) * SECONDS_PER[unit as DurationUnit];
}

function parseOrThrow<T>(schema: z.ZodType<T>, raw: Record<string, unknown>): T {
  // A blank value (FOO=) means "not set", so it gets the default instead of coercing to 0.
  const set = Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== ''));
  const result = schema.safeParse(set);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

/** Throws one readable error listing every bad setting. */
export const validateEnv = (raw: Record<string, unknown>): Env => parseOrThrow(EnvSchema, raw);
export const validateSeedEnv = (raw: Record<string, unknown>): SeedEnv =>
  parseOrThrow(SeedEnvSchema, raw);
