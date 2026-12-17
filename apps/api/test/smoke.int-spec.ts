import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp } from './app.js';

describe('smoke', () => {
  let app: NestExpressApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('GET /health/ready → 200 against the real database', async () => {
    await request(app.getHttpServer()).get('/health/ready').expect(200, { status: 'ok' });
  });

  it('an unknown route → 404 problem+json with a request id', async () => {
    const res = await request(app.getHttpServer())
      .get('/nope?search=secret')
      .expect(404)
      .expect('Content-Type', /application\/problem\+json/);
    expect(res.body).toEqual({
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      instance: '/nope',
      errorCode: 'not_found',
      requestId: res.headers['x-request-id'],
    });
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });
});
