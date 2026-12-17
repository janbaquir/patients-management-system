import { HttpStatus } from '@nestjs/common';
import {
  ApiPath,
  ErrorCode,
  HealthStatus,
  HttpHeader,
  MediaType,
  ProblemType,
} from '@pms/contracts';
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
    await request(app.getHttpServer())
      .get(ApiPath.HealthReady)
      .expect(HttpStatus.OK, { status: HealthStatus.Ok });
  });

  it('malformed JSON → 400 bad_request that never quotes the body', async () => {
    const incomingId = 'malformed-json-0001';
    const res = await request(app.getHttpServer())
      .post(ApiPath.Login)
      .set(HttpHeader.ContentType, MediaType.Json)
      .set(HttpHeader.RequestId, incomingId)
      .send('{"email":"a@b.co","password":"hunter2",')
      .expect(HttpStatus.BAD_REQUEST);
    expect(res.body).toMatchObject({
      errorCode: ErrorCode.BadRequest,
      detail: 'The request body is not valid JSON.',
      requestId: incomingId,
    });
    expect(JSON.stringify(res.body)).not.toContain('hunter2');
  });

  it('an unknown route → 404 problem+json with a request id', async () => {
    const res = await request(app.getHttpServer())
      .get('/nope?search=secret')
      .expect(HttpStatus.NOT_FOUND)
      .expect((r) => expect(r.headers[HttpHeader.ContentType]).toContain(MediaType.ProblemJson));
    expect(res.body).toEqual({
      type: ProblemType.AboutBlank,
      title: 'Not Found',
      status: HttpStatus.NOT_FOUND,
      instance: '/nope',
      errorCode: ErrorCode.NotFound,
      requestId: res.headers[HttpHeader.RequestId],
    });
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });
});
