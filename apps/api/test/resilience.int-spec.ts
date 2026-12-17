import { HttpStatus } from '@nestjs/common';
import { ApiPath, ErrorCode, HttpHeader, MediaType, Role } from '@pms/contracts';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { inject } from 'vitest';
import { createTestApp, resetDb } from './app.js';
import { bearer, tokenFor } from './auth.js';
import { FIXTURE, insertPatients } from './patients.js';

describe('simulated faults (chaos forced on)', () => {
  let app: NestExpressApplication;
  beforeAll(async () => {
    app = await createTestApp({
      env: {
        CHAOS_ENABLED: 'true',
        CHAOS_FAILURE_RATE: '1',
        CHAOS_SPIKE_RATE: '0',
        CHAOS_LATENCY_MIN_MS: '0',
        CHAOS_LATENCY_MAX_MS: '0',
      },
    });
  });
  afterAll(async () => {
    await app.close();
  });

  it('GET /patients → 503 dependency_unavailable with Retry-After and a problem body', async () => {
    const res = await request(app.getHttpServer())
      .get(ApiPath.Patients)
      .set(bearer(tokenFor(Role.User)))
      .expect(HttpStatus.SERVICE_UNAVAILABLE)
      .expect((r) => expect(r.headers[HttpHeader.ContentType]).toContain(MediaType.ProblemJson));
    expect(res.headers[HttpHeader.RetryAfter]).toBe('2');
    expect(res.body).toMatchObject({
      status: HttpStatus.SERVICE_UNAVAILABLE,
      errorCode: ErrorCode.DependencyUnavailable,
    });
    expect(res.body).toHaveProperty('requestId', res.headers[HttpHeader.RequestId]);
  });

  it('a failed write never reaches the database', async () => {
    await resetDb();
    await request(app.getHttpServer())
      .post(ApiPath.Patients)
      .set(bearer(tokenFor(Role.Admin)))
      .send({
        firstName: 'A',
        lastName: 'B',
        email: 'ab@example.com',
        phoneNumber: '+12125550100',
        dob: '1990-01-01',
      })
      .expect(HttpStatus.SERVICE_UNAVAILABLE);
    const client = new pg.Client({ connectionString: inject('databaseUrl') });
    await client.connect();
    const { rows } = await client.query<{ n: string }>('SELECT count(*) AS n FROM patients');
    await client.end();
    expect(rows[0]?.n).toBe('0');
  });

  it('auth and health are not wrapped by the simulation', async () => {
    await request(app.getHttpServer()).get(ApiPath.HealthReady).expect(HttpStatus.OK);
  });
});

describe('a real database timeout (locked table, statement_timeout 200 ms)', () => {
  let app: NestExpressApplication;
  let locker: pg.Client;
  beforeAll(async () => {
    await resetDb();
    await insertPatients(FIXTURE.slice(0, 2));
    app = await createTestApp({ env: { DB_STATEMENT_TIMEOUT_MS: '200' } });
    locker = new pg.Client({ connectionString: inject('databaseUrl') });
    await locker.connect();
  });
  afterAll(async () => {
    await locker.end();
    await app.close();
  });

  it('GET /patients → 503 dependency_timeout with Retry-After: 1, then recovers', async () => {
    await locker.query('BEGIN');
    await locker.query('LOCK TABLE patients IN ACCESS EXCLUSIVE MODE');
    try {
      const res = await request(app.getHttpServer())
        .get(ApiPath.Patients)
        .set(bearer(tokenFor(Role.User)))
        .expect(HttpStatus.SERVICE_UNAVAILABLE);
      expect(res.headers[HttpHeader.RetryAfter]).toBe('1');
      expect(res.body).toMatchObject({ errorCode: ErrorCode.DependencyTimeout });
    } finally {
      await locker.query('ROLLBACK');
    }
    await request(app.getHttpServer())
      .get(ApiPath.Patients)
      .set(bearer(tokenFor(Role.User)))
      .expect(HttpStatus.OK);
  });
});
