import { HttpStatus } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  ApiPath,
  CacheDirective,
  ErrorCode,
  HttpHeader,
  LoginResponse,
  Role,
} from '@pms/contracts';
import request from 'supertest';
import { createTestApp } from './app.js';
import { TEST_USERS } from './users.js';

// This app stays under the 5-per-minute login limit; the limit has its own file and app.
describe('POST /auth/login', () => {
  let app: NestExpressApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  const login = (body: object) => request(app.getHttpServer()).post(ApiPath.Login).send(body);

  it('200 with exactly { token, user: { email, role } }', async () => {
    const { admin } = TEST_USERS;
    const res = await login({
      email: ` ${admin.email.toUpperCase()} `,
      password: admin.password,
    }).expect(HttpStatus.OK);
    expect(LoginResponse.strict().parse(res.body)).toEqual(res.body);
    expect(Object.keys(res.body as object).sort()).toEqual(['token', 'user']);
    expect(res.body).toMatchObject({ user: { email: admin.email, role: Role.Admin } });
    expect(res.headers[HttpHeader.CacheControl]).toBe(CacheDirective.NoStore);
  });

  it('the same generic 401 for an unknown email and a wrong password', async () => {
    const unknown = await login({ email: 'nobody@test.local', password: 'whatever' }).expect(
      HttpStatus.UNAUTHORIZED,
    );
    const wrong = await login({ email: TEST_USERS.user.email, password: 'wrong-password' }).expect(
      HttpStatus.UNAUTHORIZED,
    );
    for (const res of [unknown, wrong]) {
      expect(res.body).toMatchObject({
        errorCode: ErrorCode.InvalidCredentials,
        detail: 'Invalid email or password.',
      });
    }
  });

  it('400 validation_failed on a bad body, naming the field', async () => {
    const res = await login({ email: 'not-an-email', password: '' }).expect(HttpStatus.BAD_REQUEST);
    expect(res.body).toMatchObject({ errorCode: ErrorCode.ValidationFailed });
    expect((res.body as { errors: { field: string }[] }).errors.map((e) => e.field).sort()).toEqual(
      ['email', 'password'],
    );
  });
});
