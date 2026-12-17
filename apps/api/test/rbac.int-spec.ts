import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp, resetDb } from './app.js';
import { bearer, tokenFor } from './auth.js';
import { FIXTURE, insertPatients } from './patients.js';
import { TEST_USERS } from './users.js';

type Method = 'get' | 'post' | 'put' | 'delete';
type Caller = 'anonymous' | 'user' | 'admin';

const body = {
  firstName: 'Rosalind',
  lastName: 'Franklin',
  email: 'rosalind@example.com',
  phoneNumber: '+14155550190',
  dob: '1980-07-25',
};

// [method, path, anonymous, user, admin] — every endpoint × every role, plus the public routes.
const MATRIX: [Method, string, number, number, number][] = [
  ['get', '/patients', 401, 200, 200],
  ['get', '/patients/:id', 401, 200, 200],
  ['post', '/patients', 401, 403, 201],
  ['put', '/patients/:id', 401, 403, 200],
  ['delete', '/patients/:id', 401, 403, 200],
  ['get', '/health/live', 200, 200, 200],
  ['get', '/health/ready', 200, 200, 200],
];

const CASES = MATRIX.flatMap(([method, path, ...statuses]) =>
  (['anonymous', 'user', 'admin'] as const).map(
    (caller, i) => [method, path, caller, statuses[i]!] as [Method, string, Caller, number],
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
    let req = request(app.getHttpServer())[method](path.replace(':id', id!));
    if (caller !== 'anonymous') req = req.set(bearer(tokenFor(caller)));
    if (method === 'post' || method === 'put') req = req.send(body);
    const res = await req.expect(status);
    if (status >= 400) {
      expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      expect(res.body).toMatchObject({
        errorCode: status === 401 ? 'missing_credentials' : 'forbidden',
      });
    }
  });

  it.each([
    ['anonymous', 200],
    ['user', 200],
    ['admin', 200],
  ] as const)('POST /auth/login is public (%s)', async (caller, status) => {
    let req = request(app.getHttpServer()).post('/auth/login');
    if (caller !== 'anonymous') req = req.set(bearer(tokenFor(caller)));
    await req
      .send({ email: TEST_USERS.user.email, password: TEST_USERS.user.password })
      .expect(status);
  });
});
