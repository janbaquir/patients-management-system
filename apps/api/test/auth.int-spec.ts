import type { NestExpressApplication } from '@nestjs/platform-express';
import { LoginResponse } from '@pms/contracts';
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
  const login = (body: object) => request(app.getHttpServer()).post('/auth/login').send(body);

  it('200 with exactly { token, user: { email, role } }', async () => {
    const { admin } = TEST_USERS;
    const res = await login({
      email: ` ${admin.email.toUpperCase()} `,
      password: admin.password,
    }).expect(200);
    expect(LoginResponse.strict().parse(res.body)).toEqual(res.body);
    expect(Object.keys(res.body as object).sort()).toEqual(['token', 'user']);
    expect(res.body).toMatchObject({ user: { email: admin.email, role: 'admin' } });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('the same generic 401 for an unknown email and a wrong password', async () => {
    const unknown = await login({ email: 'nobody@test.local', password: 'whatever' }).expect(401);
    const wrong = await login({ email: TEST_USERS.user.email, password: 'wrong-password' }).expect(
      401,
    );
    for (const res of [unknown, wrong]) {
      expect(res.body).toMatchObject({
        errorCode: 'invalid_credentials',
        detail: 'Invalid email or password.',
      });
    }
  });

  it('400 validation_failed on a bad body, naming the field', async () => {
    const res = await login({ email: 'not-an-email', password: '' }).expect(400);
    expect(res.body).toMatchObject({ errorCode: 'validation_failed' });
    expect((res.body as { errors: { field: string }[] }).errors.map((e) => e.field).sort()).toEqual(
      ['email', 'password'],
    );
  });
});
