import { HttpStatus } from '@nestjs/common';
import { ApiPath, ErrorCode, HttpHeader } from '@pms/contracts';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp } from './app.js';

const LIMIT = 5;

// Its own app, so the throttler's in-memory storage starts empty and attempt LIMIT + 1 is the first 429.
describe('login rate limit', () => {
  let app: NestExpressApplication;
  beforeAll(async () => {
    app = await createTestApp({ env: { LOGIN_RATE_LIMIT: String(LIMIT) } });
  });
  afterAll(async () => {
    await app.close();
  });

  it('the 6th bad login within a minute → 429 rate_limited with Retry-After', async () => {
    const attempt = () =>
      request(app.getHttpServer())
        .post(ApiPath.Login)
        .send({ email: 'x@test.local', password: 'nope' });
    for (let i = 1; i <= LIMIT; i++) await attempt().expect(HttpStatus.UNAUTHORIZED);
    const res = await attempt().expect(HttpStatus.TOO_MANY_REQUESTS);
    expect(res.body).toMatchObject({
      errorCode: ErrorCode.RateLimited,
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
    expect(Number(res.headers[HttpHeader.RetryAfter])).toBeGreaterThan(0);
  });

  it('30 health checks are never limited', async () => {
    for (let i = 0; i < 30; i++)
      await request(app.getHttpServer()).get(ApiPath.HealthReady).expect(HttpStatus.OK);
  });
});
