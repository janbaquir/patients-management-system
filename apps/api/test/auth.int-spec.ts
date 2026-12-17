import { HttpStatus } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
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
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER } from '../src/auth/jwt.js';
import { durationToSeconds } from '../src/config/env.js';
import { TEST_ENV, createTestApp } from './app.js';
import { bearer } from './auth.js';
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

  // The token AuthModule really signs, not one the test signs itself: dropping expiresIn or issuer
  // from the module's signOptions fails here.
  it('the login token carries the role, issuer, audience and TTL, and opens the API', async () => {
    const { user } = TEST_USERS;
    const res = await login({ email: user.email, password: user.password }).expect(HttpStatus.OK);
    const { token } = LoginResponse.parse(res.body);
    const claims = await new JwtService().verifyAsync<Record<string, unknown>>(token, {
      secret: TEST_ENV.JWT_SECRET,
      algorithms: [JWT_ALGORITHM],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
    expect(claims).toMatchObject({ sub: user.id, email: user.email, role: Role.User });
    expect(Number(claims['exp']) - Number(claims['iat'])).toBe(durationToSeconds(TEST_ENV.JWT_TTL));
    await request(app.getHttpServer())
      .get(ApiPath.Patients)
      .set(bearer(token))
      .expect(HttpStatus.OK);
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
