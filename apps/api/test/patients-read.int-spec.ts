import { HttpStatus } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  ApiPath,
  CacheDirective,
  ErrorCode,
  HttpHeader,
  LIST_LIMITS,
  ListPatientsResponse,
  Patient,
  patientPath,
  Role,
  SortField,
  SortOrder,
} from '@pms/contracts';
import request from 'supertest';
import { createTestApp, resetDb } from './app.js';
import { bearer, tokenFor } from './auth.js';
import { FIXTURE, insertPatients, insertWithIds } from './patients.js';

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
      .get(`${ApiPath.Patients}${query}`)
      .set(bearer(tokenFor(Role.User)));

  const lastNames = (body: ListBody) => body.data.map((p) => p.lastName);
  const fullNames = (body: ListBody) => body.data.map((p) => `${p.firstName} ${p.lastName}`);

  it.each<[string, string, (body: ListBody) => void]>([
    [
      'defaults: page 1, limit 10, all rows',
      '',
      (b) =>
        expect(b).toMatchObject({
          page: LIST_LIMITS.defaultPage,
          limit: LIST_LIMITS.defaultLimit,
          total: FIXTURE.length,
        }),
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
      'a page past the end is empty with the real total',
      '?page=99',
      (b) => expect(b).toMatchObject({ data: [], total: FIXTURE.length }),
    ],
    [
      'sortBy=dob desc',
      `?sortBy=${SortField.Dob}&sortOrder=${SortOrder.Desc}`,
      (b) => expect(b.data[0]?.dob).toBe('2000-02-29'),
    ],
    [
      'sortBy=firstName',
      `?sortBy=${SortField.FirstName}`,
      (b) => expect(b.data[0]?.firstName).toBe('Ada'),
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
    ['a blank search is no search', '?search=%20%20%20', (b) => expect(b.total).toBe(9)],
  ])('%s', async (_name, query, check) => {
    const res = await list(query).expect(HttpStatus.OK);
    expect(ListPatientsResponse.strict().parse(res.body)).toEqual(res.body);
    check(res.body as ListBody);
  });

  it.each([
    ['limit=0', '?limit=0'],
    ['limit=101', '?limit=101'],
    ['page=0', '?page=0'],
    ['page=abc', '?page=abc'],
    ['sortBy=email (not whitelisted)', '?sortBy=email'],
    ['a NUL in the search (Postgres would reject it)', '?search=a%00b'],
    ['sortOrder=up', '?sortOrder=up'],
    ['a 101-character search', `?search=${'a'.repeat(101)}`],
    ['six search terms', '?search=a%20b%20c%20d%20e%20f'],
  ])('%s → 400 validation_failed', async (_name, query) => {
    const res = await list(query).expect(HttpStatus.BAD_REQUEST);
    expect(res.body).toMatchObject({ errorCode: ErrorCode.ValidationFailed });
  });

  it('responses carrying patient data are not cached', async () => {
    const res = await list('').expect(HttpStatus.OK);
    expect(res.headers[HttpHeader.CacheControl]).toBe(CacheDirective.NoStore);
  });

  it('GET /patients/:id returns exactly the Patient shape', async () => {
    const res = await request(app.getHttpServer())
      .get(`${ApiPath.Patients}/${ids[3]}`)
      .set(bearer(tokenFor(Role.User)))
      .expect(HttpStatus.OK)
      .expect(HttpHeader.CacheControl, CacheDirective.NoStore);
    expect(Patient.strict().parse(res.body)).toEqual(res.body);
    expect(res.body).toMatchObject({ firstName: 'Zoë', dob: '2000-02-29', version: 1 });
  });

  it('GET /patients/abc → 400; an unknown GUID → 404', async () => {
    const auth = bearer(tokenFor(Role.User));
    await request(app.getHttpServer())
      .get(patientPath('abc'))
      .set(auth)
      .expect(HttpStatus.BAD_REQUEST);
    const res = await request(app.getHttpServer())
      .get(patientPath('11111111-1111-1111-1111-111111111111'))
      .set(auth)
      .expect(HttpStatus.NOT_FOUND)
      .expect(HttpHeader.CacheControl, CacheDirective.NoStore);
    expect(res.body).toMatchObject({ errorCode: ErrorCode.NotFound });
  });

  it('limit and page slice the sorted result', async () => {
    const all = (await list('?limit=100').expect(HttpStatus.OK)).body as ListBody;
    const res = await list('?limit=2&page=2').expect(HttpStatus.OK);
    expect(res.body).toMatchObject({ page: 2, limit: 2, total: 9 });
    expect(lastNames(res.body as ListBody)).toEqual(lastNames(all).slice(2, 4));
  });

  it('30 list calls in a row are never rate limited', async () => {
    for (let i = 0; i < 30; i++) await list('?limit=1').expect(HttpStatus.OK);
  });
});

describe('GET /patients edge rows', () => {
  let app: NestExpressApplication;
  // Same names, dob and createdAt, inserted in reverse id order: only the tie-breaker orders them.
  const FIRST = '00000000-0000-4000-8000-000000000001';
  const SECOND = '00000000-0000-4000-8000-000000000002';
  const twin = {
    firstName: 'Sam',
    lastName: 'Twin',
    phoneNumber: '+14155550111',
    dob: '1999-01-01',
  };
  const BACKSLASH = 'Back\\slash';

  beforeAll(async () => {
    app = await createTestApp();
    await resetDb();
    await insertWithIds([
      { ...twin, id: SECOND, email: 'twin.2@example.com' },
      { ...twin, id: FIRST, email: 'twin.1@example.com' },
    ]);
    await insertPatients([{ ...twin, lastName: BACKSLASH, email: 'back@example.com' }]);
  });
  afterAll(async () => {
    await app.close();
  });

  const list = (params: Record<string, string>) =>
    request(app.getHttpServer())
      .get(`${ApiPath.Patients}?${new URLSearchParams(params).toString()}`)
      .set(bearer(tokenFor(Role.User)))
      .expect(HttpStatus.OK)
      .then((res) => res.body as ListBody);

  it.each(Object.values(SortField))('sortBy=%s: ties page in id order', async (sortBy) => {
    const seen: string[] = [];
    for (let page = 1; page <= 3; page++) {
      const body = await list({ sortBy, limit: '1', page: String(page) });
      seen.push(...body.data.map((p) => p.id));
    }
    expect(seen.filter((id) => id === FIRST || id === SECOND)).toEqual([FIRST, SECOND]);
  });

  it('a backslash in the search matches only a literal backslash', async () => {
    const body = await list({ search: '\\' });
    expect(body.data.map((p) => p.lastName)).toEqual([BACKSLASH]);
  });
});
