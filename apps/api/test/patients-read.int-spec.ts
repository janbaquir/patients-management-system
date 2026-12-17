import type { NestExpressApplication } from '@nestjs/platform-express';
import { ListPatientsResponse, Patient } from '@pms/contracts';
import request from 'supertest';
import { createTestApp, resetDb } from './app.js';
import { bearer, tokenFor } from './auth.js';
import { FIXTURE, insertPatients } from './patients.js';

type ListBody = { data: Patient[]; total: number; page: number; limit: number };

describe('GET /patients and GET /patients/:id', () => {
  let app: NestExpressApplication;
  let ids: string[];
  beforeAll(async () => {
    app = await createTestApp();
    await resetDb();
    ids = await insertPatients(FIXTURE);
  });
  afterAll(async () => {
    await app.close();
  });
  const list = (query: string) =>
    request(app.getHttpServer())
      .get(`/patients${query}`)
      .set(bearer(tokenFor('user')));

  const lastNames = (body: ListBody) => body.data.map((p) => p.lastName);
  const fullNames = (body: ListBody) => body.data.map((p) => `${p.firstName} ${p.lastName}`);

  it.each<[string, string, (body: ListBody) => void]>([
    [
      'defaults: page 1, limit 10, all rows',
      '',
      (b) => expect(b).toMatchObject({ page: 1, limit: 10, total: 9 }),
    ],
    [
      'default sort is lastName asc, then firstName',
      '',
      (b) => {
        expect(lastNames(b)[0]).toBe('Hopper');
        expect(fullNames(b).filter((n) => n.endsWith('Smith'))).toEqual([
          'Alex Smith',
          'Sam Smith',
        ]);
      },
    ],
    [
      'limit and page slice the result',
      '?limit=2&page=2',
      (b) => {
        expect(b).toMatchObject({ page: 2, limit: 2, total: 9 });
        expect(b.data).toHaveLength(2);
      },
    ],
    [
      'a page past the end is empty with the real total',
      '?page=99',
      (b) => expect(b).toMatchObject({ data: [], total: 9 }),
    ],
    [
      'sortBy=dob desc',
      '?sortBy=dob&sortOrder=desc',
      (b) => expect(b.data[0]?.dob).toBe('2000-02-29'),
    ],
    ['sortBy=firstName', '?sortBy=firstName', (b) => expect(b.data[0]?.firstName).toBe('Ada')],
    [
      'equal dobs never swap between pages (id tie-breaker)',
      '?sortBy=dob&limit=100',
      (b) => {
        const twins = b.data.filter((p) => p.dob === '1999-01-01').map((p) => p.id);
        expect(twins).toEqual([...twins].sort());
      },
    ],
    ['search is case-insensitive on names', '?search=SMITH', (b) => expect(b.total).toBe(2)],
    [
      'every term must match (AND)',
      '?search=smith%20sam',
      (b) => expect(fullNames(b)).toEqual(['Sam Smith']),
    ],
    [
      'search matches the email',
      '?search=grace@ex',
      (b) => expect(lastNames(b)).toEqual(['Hopper']),
    ],
    [
      'unicode names match',
      '?search=nguy%E1%BB%85n',
      (b) => expect(lastNames(b)).toEqual(['Nguyễn']),
    ],
    ['apostrophes match', "?search=o'brien", (b) => expect(lastNames(b)).toEqual(["O'Brien"])],
    [
      '3+ digits also match the phone digits',
      '?search=555-0103',
      (b) => expect(lastNames(b)).toEqual(['Hopper']),
    ],
    ['a formatted area code matches by digits', '?search=(415)', (b) => expect(b.total).toBe(2)],
    ['% matches literally, not everything', '?search=%25', (b) => expect(b.total).toBe(0)],
    [
      '_ matches literally, not any character',
      '?search=e_c',
      (b) => expect(lastNames(b)).toEqual(['Snake_Case']),
    ],
    ['a backslash matches literally', '?search=%5C', (b) => expect(b.total).toBe(0)],
    ['a blank search is no search', '?search=%20%20%20', (b) => expect(b.total).toBe(9)],
  ])('%s', async (_name, query, check) => {
    const res = await list(query).expect(200);
    expect(ListPatientsResponse.strict().parse(res.body)).toEqual(res.body);
    check(res.body as ListBody);
  });

  it.each([
    ['limit=0', '?limit=0'],
    ['limit=101', '?limit=101'],
    ['page=0', '?page=0'],
    ['page=abc', '?page=abc'],
    ['sortBy=email (not whitelisted)', '?sortBy=email'],
    ['sortOrder=up', '?sortOrder=up'],
    ['a 101-character search', `?search=${'a'.repeat(101)}`],
    ['six search terms', '?search=a%20b%20c%20d%20e%20f'],
  ])('%s → 400 validation_failed', async (_name, query) => {
    const res = await list(query).expect(400);
    expect(res.body).toMatchObject({ errorCode: 'validation_failed' });
  });

  it('responses carrying patient data are not cached', async () => {
    const res = await list('').expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('GET /patients/:id returns exactly the Patient shape', async () => {
    const res = await request(app.getHttpServer())
      .get(`/patients/${ids[3]}`)
      .set(bearer(tokenFor('user')))
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(Patient.strict().parse(res.body)).toEqual(res.body);
    expect(res.body).toMatchObject({ firstName: 'Zoë', dob: '2000-02-29', version: 1 });
  });

  it('GET /patients/abc → 400; an unknown GUID → 404', async () => {
    const auth = bearer(tokenFor('user'));
    await request(app.getHttpServer()).get('/patients/abc').set(auth).expect(400);
    const res = await request(app.getHttpServer())
      .get('/patients/11111111-1111-1111-1111-111111111111')
      .set(auth)
      .expect(404);
    expect(res.body).toMatchObject({ errorCode: 'not_found' });
  });

  it('30 list calls in a row are never rate limited', async () => {
    for (let i = 0; i < 30; i++) await list('?limit=1').expect(200);
  });
});
