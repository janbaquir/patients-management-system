import { Controller, Get, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { type Actor, CurrentUser, RequirePermission } from '../src/auth/decorators.js';
import { createTestApp } from './app.js';
import { bearer, tokenFor } from './auth.js';
import { TEST_USERS } from './users.js';

/** Test-only routes, so the guards are proven before the patient routes exist. */
@Controller('probe')
class ProbeController {
  @Get('read')
  @RequirePermission('patients:read')
  read(@CurrentUser() user: Actor) {
    return user;
  }

  @Post('create')
  @RequirePermission('patients:create')
  create() {
    return { ok: true };
  }

  @Get('undecorated') // no @RequirePermission: must be refused, even for admin
  undecorated() {
    return { ok: true };
  }
}

const b64url = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');

describe('authentication and permission guards', () => {
  let app: NestExpressApplication;
  beforeAll(async () => {
    app = await createTestApp({ controllers: [ProbeController] });
  });
  afterAll(async () => {
    await app.close();
  });
  const get = (path: string, headers: Record<string, string> = {}) =>
    request(app.getHttpServer()).get(path).set(headers);

  it.each([
    ['no Authorization header', {}],
    ['a non-Bearer scheme', { Authorization: 'Basic dXNlcjpwYXNz' }],
    ['an empty Bearer', { Authorization: 'Bearer ' }],
  ])('%s → 401 missing_credentials', async (_name, headers) => {
    const res = await get('/probe/read', headers).expect(401);
    expect(res.body).toMatchObject({ errorCode: 'missing_credentials' });
    expect(res.headers['www-authenticate']).toBe('Bearer realm="pms"');
  });

  const admin = tokenFor('admin');
  const [header, payload, signature] = admin.split('.') as [string, string, string];
  it.each([
    ['an expired token', tokenFor('user', { expiresIn: -10 }), 'token_expired'],
    [
      'a tampered payload',
      `${header}.${b64url({ sub: TEST_USERS.user.id, role: 'admin' })}.${signature}`,
      'invalid_token',
    ],
    ['a tampered signature', `${header}.${payload}.${signature.slice(0, -2)}xx`, 'invalid_token'],
    [
      'a token signed with another secret',
      tokenFor('admin', { secret: 'another-secret-0123456789abcdef0123' }),
      'invalid_token',
    ],
    ['the wrong audience', tokenFor('admin', { audience: 'someone-else' }), 'invalid_token'],
    ['the wrong issuer', tokenFor('admin', { issuer: 'someone-else' }), 'invalid_token'],
    ['alg "none"', `${b64url({ alg: 'none', typ: 'JWT' })}.${payload}.`, 'invalid_token'],
    [
      'a user that no longer exists',
      tokenFor('admin', { sub: '00000000-0000-4000-8000-0000000000ff' }),
      'invalid_token',
    ],
    ['a non-uuid subject', tokenFor('admin', { sub: 'not-a-uuid' }), 'invalid_token'],
    ['garbage', 'not.a.jwt', 'invalid_token'],
  ])('%s → 401 %s', async (_name, token, errorCode) => {
    const res = await get('/probe/read', bearer(token)).expect(401);
    expect(res.body).toMatchObject({ errorCode });
    expect(res.headers['www-authenticate']).toBe('Bearer realm="pms", error="invalid_token"');
  });

  it('a valid user token reaches a read route, with the user loaded from the database', async () => {
    const res = await get('/probe/read', bearer(tokenFor('user'))).expect(200);
    const { id, email, role } = TEST_USERS.user;
    expect(res.body).toEqual({ id, email, role });
  });

  it('a user token on a patients:create route → 403 forbidden, naming no permission', async () => {
    const res = await request(app.getHttpServer())
      .post('/probe/create')
      .set(bearer(tokenFor('user')))
      .expect(403);
    expect(res.body).toMatchObject({ errorCode: 'forbidden' });
    expect(JSON.stringify(res.body)).not.toContain('patients:');
  });

  it('an admin token on a patients:create route → allowed', async () => {
    await request(app.getHttpServer())
      .post('/probe/create')
      .set(bearer(tokenFor('admin')))
      .expect(201);
  });

  it('a route without @RequirePermission → 403, even for admin', async () => {
    const res = await get('/probe/undecorated', bearer(tokenFor('admin'))).expect(403);
    expect(res.body).toMatchObject({ errorCode: 'forbidden' });
  });

  it('login and health stay public', async () => {
    await get('/health/live').expect(200);
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: TEST_USERS.user.email, password: TEST_USERS.user.password })
      .expect(200);
  });
});
