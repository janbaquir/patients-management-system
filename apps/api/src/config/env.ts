import { z } from 'zod';

const ms = (fallback: number) => z.coerce.number().int().min(0).default(fallback);
const rate = (fallback: number) => z.coerce.number().min(0).max(1).default(fallback);

/** Every setting the API reads, validated once at startup so a bad deploy fails fast and loudly. */
export const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'Must be a postgresql:// URL'),
    PORT: z.coerce.number().int().min(1).max(65535).default(9301),
    JWT_SECRET: z.string().min(32, 'Must be at least 32 characters'),
    JWT_TTL: z
      .string()
      .regex(/^\d+[smhd]$/, 'Use a duration such as 30m or 2m')
      .default('30m'),
    BCRYPT_COST: z.coerce.number().int().min(4).max(15).default(12),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    TRUST_PROXY: z.coerce.number().int().min(0).default(1),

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

    DB_TIMEOUT_MS: ms(3000),
    DB_STATEMENT_TIMEOUT_MS: ms(2500),
    BREAKER_FAILURES: z.coerce.number().int().min(1).default(5),
    BREAKER_HALF_OPEN_MS: ms(10000),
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

const UNIT_SECONDS = { s: 1, m: 60, h: 3600, d: 86400 } as const;

/** "30m" → 1800. JWT_TTL is validated by the schema above, so the format is known. */
export function durationToSeconds(duration: string): number {
  const unit = duration.slice(-1) as keyof typeof UNIT_SECONDS;
  return Number(duration.slice(0, -1)) * UNIT_SECONDS[unit];
}

/** Used by ConfigModule.forRoot({ validate }). Throws one readable error listing every bad setting. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = EnvSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
