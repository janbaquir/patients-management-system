import { HttpStatus } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiPath, ErrorCode, HttpHeader, MediaType, patientPath, Role } from '@pms/contracts';
import request from 'supertest';
import { createTestApp, resetDb } from './app.js';
import { bearer, tokenFor } from './auth.js';
import { FIXTURE, insertPatients } from './patients.js';
import { TEST_USERS } from './users.js';

type Method = 'get' | 'post' | 'put' | 'delete';
const ANONYMOUS = 'anonymous';
type Caller = typeof ANONYMOUS | Role;
const CALLERS = [ANONYMOUS, Role.User, Role.Admin] as const;
const ID = ':id';
const BY_ID = patientPath(ID);
const { OK, CREATED, UNAUTHORIZED, FORBIDDEN } = HttpStatus;

const body = {
  firstName: 'Rosalind',
  lastName: 'Franklin',
  email: 'rosalind@example.com',
  phoneNumber: '+14155550190',
  dob: '1980-07-25',
};

// [method, path, anonymous, user, admin] — every endpoint × every role, plus the public routes.
const MATRIX: [Method, string, HttpStatus, HttpStatus, HttpStatus][] = [
  ['get', ApiPath.Patients, UNAUTHORIZED, OK, OK],
  ['get', BY_ID, UNAUTHORIZED, OK, OK],
  ['post', ApiPath.Patients, UNAUTHORIZED, FORBIDDEN, CREATED],
  ['put', BY_ID, UNAUTHORIZED, FORBIDDEN, OK],
  ['delete', BY_ID, UNAUTHORIZED, FORBIDDEN, OK],
  ['get', ApiPath.HealthLive, OK, OK, OK],
  ['get', ApiPath.HealthReady, OK, OK, OK],
];

const CASES = MATRIX.flatMap(([method, path, ...statuses]) =>
  CALLERS.map(
    (caller, i) => [method, path, caller, statuses[i]!] as [Method, string, Caller, HttpStatus],
  ),
);

describe('RBAC matrix', () => {
  let app: NestExpressApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb();
  });
  afterAll(async () => {
    await app.close();
  });

  it.each(CASES)('%s %s as %s → %i', async (method, path, caller, status) => {
    const [id] = await insertPatients(FIXTURE.slice(0, 1));
    let req = request(app.getHttpServer())[method](path.replace(ID, id!));
    if (caller !== ANONYMOUS) req = req.set(bearer(tokenFor(caller)));
    if (method === 'post' || method === 'put') req = req.send(body);
    const res = await req.expect(status);
    if (status >= HttpStatus.BAD_REQUEST) {
      expect(res.headers[HttpHeader.ContentType]).toContain(MediaType.ProblemJson);
      expect(res.body).toMatchObject({
        errorCode: status === UNAUTHORIZED ? ErrorCode.MissingCredentials : ErrorCode.Forbidden,
      });
    }
  });

  it.each(CALLERS)('POST /auth/login is public (%s)', async (caller) => {
    let req = request(app.getHttpServer()).post(ApiPath.Login);
    if (caller !== ANONYMOUS) req = req.set(bearer(tokenFor(caller)));
    await req.send({ email: TEST_USERS.user.email, password: TEST_USERS.user.password }).expect(OK);
  });
});
