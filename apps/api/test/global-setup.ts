import { execFileSync } from 'node:child_process';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import bcrypt from 'bcrypt';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { TEST_BCRYPT_COST, TEST_USERS } from './users.js';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

let container: StartedPostgreSqlContainer | undefined;

/** One throwaway PostgreSQL 18 for the whole run: migrated with the real migrations, two users. */
export async function setup(project: TestProject) {
  container = await new PostgreSqlContainer('postgres:18-alpine')
    .withDatabase('pms_test')
    .withUsername('pms')
    .withPassword('pms_test_only')
    .start();
  const databaseUrl = container.getConnectionUri();

  execFileSync('node_modules/.bin/prisma', ['migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });

  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  for (const u of Object.values(TEST_USERS)) {
    await client.query(
      'INSERT INTO users (id, email, "passwordHash", role) VALUES ($1, $2, $3, $4)',
      [u.id, u.email, await bcrypt.hash(u.password, TEST_BCRYPT_COST), u.role],
    );
  }
  await client.end();
  project.provide('databaseUrl', databaseUrl);
}

export async function teardown() {
  await container?.stop();
}
