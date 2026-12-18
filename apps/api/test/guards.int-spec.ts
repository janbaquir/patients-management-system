import { Controller, Get, HttpStatus, Post } from '@nestjs/common';
import {
  ApiPath,
  AuthScheme,
  CacheDirective,
  ErrorCode,
  HttpHeader,
  Permission,
  Role,
} from '@pms/contracts';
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
  @RequirePermission(Permission.PatientsRead)
  read(@CurrentUser() user: Actor) {
    return user;
  }

  @Post('create')
  @RequirePermission(Permission.PatientsCreate)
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
    ['a non-Bearer scheme', { [HttpHeader.Authorization]: 'Basic dXNlcjpwYXNz' }],
    ['an empty Bearer', { [HttpHeader.Authorization]: `${AuthScheme.Bearer} ` }],
  ])('%s → 401 missing_credentials', async (_name, headers) => {
    const res = await get('/probe/read', headers).expect(HttpStatus.UNAUTHORIZED);
    expect(res.body).toMatchObject({ errorCode: ErrorCode.MissingCredentials });
    expect(res.headers[HttpHeader.WwwAuthenticate]).toBe('Bearer realm="pms"');
    expect(res.headers[HttpHeader.CacheControl]).toBe(CacheDirective.NoStore);
  });

  const admin = tokenFor(Role.Admin);
  const [header, payload, signature] = admin.split('.') as [string, string, string];
  it.each([
    ['an expired token', tokenFor(Role.User, { expiresIn: -10 }), ErrorCode.TokenExpired],
    [
      'a tampered payload',
      `${header}.${b64url({ sub: TEST_USERS.user.id, role: Role.Admin })}.${signature}`,
      ErrorCode.InvalidToken,
    ],
    [
      'a tampered signature',
      `${header}.${payload}.${signature.slice(0, -2)}xx`,
      ErrorCode.InvalidToken,
    ],
    [
      'a token signed with another secret',
      tokenFor(Role.Admin, { secret: 'another-secret-0123456789abcdef0123' }),
      ErrorCode.InvalidToken,
    ],
    [
      'the wrong audience',
      tokenFor(Role.Admin, { audience: 'someone-else' }),
      ErrorCode.InvalidToken,
    ],
    ['the wrong issuer', tokenFor(Role.Admin, { issuer: 'someone-else' }), ErrorCode.InvalidToken],
    ['alg "none"', `${b64url({ alg: 'none', typ: 'JWT' })}.${payload}.`, ErrorCode.InvalidToken],
    [
      'a user that no longer exists',
      tokenFor(Role.Admin, { sub: '00000000-0000-4000-8000-0000000000ff' }),
      ErrorCode.InvalidToken,
    ],
    ['a non-uuid subject', tokenFor(Role.Admin, { sub: 'not-a-uuid' }), ErrorCode.InvalidToken],
    ['garbage', 'not.a.jwt', ErrorCode.InvalidToken],
  ])('%s → 401 %s', async (_name, token, errorCode) => {
    const res = await get('/probe/read', bearer(token)).expect(HttpStatus.UNAUTHORIZED);
    expect(res.body).toMatchObject({ errorCode });
    expect(res.headers[HttpHeader.WwwAuthenticate]).toBe(
      'Bearer realm="pms", error="invalid_token"',
    );
  });

  it('a valid user token reaches a read route, with the user loaded from the database', async () => {
    const res = await get('/probe/read', bearer(tokenFor(Role.User))).expect(HttpStatus.OK);
    const { id, email, role } = TEST_USERS.user;
    expect(res.body).toEqual({ id, email, role });
  });

  it('a user token on a patients:create route → 403 forbidden, naming no permission', async () => {
    const res = await request(app.getHttpServer())
      .post('/probe/create')
      .set(bearer(tokenFor(Role.User)))
      .expect(HttpStatus.FORBIDDEN);
    expect(res.body).toMatchObject({ errorCode: ErrorCode.Forbidden });
    for (const permission of Object.values(Permission)) {
      expect(JSON.stringify(res.body)).not.toContain(permission);
    }
  });

  it('an admin token on a patients:create route → allowed', async () => {
    await request(app.getHttpServer())
      .post('/probe/create')
      .set(bearer(tokenFor(Role.Admin)))
      .expect(HttpStatus.CREATED);
  });

  it('a route without @RequirePermission → 403, even for admin', async () => {
    const res = await get('/probe/undecorated', bearer(tokenFor(Role.Admin))).expect(
      HttpStatus.FORBIDDEN,
    );
    expect(res.body).toMatchObject({ errorCode: ErrorCode.Forbidden });
  });

  it('login and health stay public', async () => {
    await get(ApiPath.HealthLive).expect(HttpStatus.OK);
    await request(app.getHttpServer())
      .post(ApiPath.Login)
      .send({ email: TEST_USERS.user.email, password: TEST_USERS.user.password })
      .expect(HttpStatus.OK);
  });
});
