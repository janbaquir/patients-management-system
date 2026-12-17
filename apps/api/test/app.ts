import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import pg from 'pg';
import { inject } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { LogLevel, NodeEnv, validateEnv } from '../src/config/env.js';
import { configureApp } from '../src/configure-app.js';
import { TEST_BCRYPT_COST } from './users.js';

/** Test defaults: quiet logs, cheap hashing, no simulated faults. Each app can override any of it. */
export const TEST_ENV = {
  NODE_ENV: NodeEnv.Test,
  JWT_SECRET: 'integration-tests-only-secret-0123456789abcdef',
  JWT_TTL: '30m',
  BCRYPT_COST: String(TEST_BCRYPT_COST),
  LOG_LEVEL: LogLevel.Silent,
  CHAOS_ENABLED: 'false',
};

export interface TestAppOptions {
  env?: Record<string, string>;
  /** Extra controllers, e.g. a probe to test guards before the patient routes exist. */
  controllers?: Type[];
}

/** The real app (same module and configureApp as main.ts) against the test container. */
export async function createTestApp(options: TestAppOptions = {}): Promise<NestExpressApplication> {
  const env = validateEnv({ ...TEST_ENV, DATABASE_URL: inject('databaseUrl'), ...options.env });
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.forRoot(env)],
    controllers: options.controllers ?? [],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.init();
  return app;
}

/** Empties the patients table; the two users stay. */
export async function resetDb(): Promise<void> {
  const client = new pg.Client({ connectionString: inject('databaseUrl') });
  await client.connect();
  try {
    await client.query('TRUNCATE patients');
  } finally {
    await client.end();
  }
}
