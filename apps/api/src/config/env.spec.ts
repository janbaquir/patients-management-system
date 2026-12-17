import { EnvSchema, validateEnv } from './env.js';

const base = {
  DATABASE_URL: 'postgresql://pms:pms@localhost:9432/pms',
  JWT_SECRET: 'x'.repeat(32),
};

describe('validateEnv', () => {
  it('applies defaults to a minimal environment', () => {
    const env = validateEnv(base);
    expect(env).toMatchObject({
      PORT: 9301,
      JWT_TTL: '30m',
      BCRYPT_COST: 12,
      TRUST_PROXY: 1,
      CHAOS_ENABLED: false,
      DB_TIMEOUT_MS: 3000,
      DB_STATEMENT_TIMEOUT_MS: 2500,
    });
    expect(env.CHAOS_SEED).toBeUndefined();
  });

  it('parses strings the way a .env file delivers them', () => {
    const env = validateEnv({ ...base, PORT: '9999', CHAOS_ENABLED: 'true', CHAOS_SEED: '' });
    expect(env.PORT).toBe(9999);
    expect(env.CHAOS_ENABLED).toBe(true);
    expect(env.CHAOS_SEED).toBeUndefined();
  });

  it('fails fast and names a missing or weak JWT_SECRET', () => {
    expect(() => validateEnv({ DATABASE_URL: base.DATABASE_URL })).toThrow(/JWT_SECRET/);
    expect(() => validateEnv({ ...base, JWT_SECRET: 'short' })).toThrow(/at least 32 characters/);
  });

  it('lists every bad setting in one error', () => {
    expect(() => validateEnv({ JWT_TTL: 'soon' })).toThrow(
      /DATABASE_URL[\s\S]*JWT_SECRET[\s\S]*JWT_TTL/,
    );
  });

  it('requires the statement timeout to fire before the API timeout', () => {
    expect(() =>
      validateEnv({ ...base, DB_TIMEOUT_MS: '1000', DB_STATEMENT_TIMEOUT_MS: '1000' }),
    ).toThrow(/DB_STATEMENT_TIMEOUT_MS/);
  });
});

describe('blank and zero values', () => {
  it('treats a blank value as unset, so the default applies', () => {
    const env = validateEnv({ ...base, LOGIN_RATE_WINDOW_MS: '', DB_CONNECT_TIMEOUT_MS: '' });
    const defaults = EnvSchema.parse(base);
    expect(env.LOGIN_RATE_WINDOW_MS).toBe(defaults.LOGIN_RATE_WINDOW_MS);
    expect(env.DB_CONNECT_TIMEOUT_MS).toBe(defaults.DB_CONNECT_TIMEOUT_MS);
  });

  it.each(['LOGIN_RATE_WINDOW_MS', 'DB_CONNECT_TIMEOUT_MS', 'HEALTH_READY_TIMEOUT_MS'])(
    'rejects %s=0, which would switch a protection off',
    (key) => {
      expect(() => validateEnv({ ...base, [key]: '0' })).toThrow(key);
    },
  );
});
