import type { NestExpressApplication } from '@nestjs/platform-express';
import { Patient } from '@pms/contracts';
import request from 'supertest';
import { createTestApp, resetDb } from './app.js';
import { bearer, tokenFor } from './auth.js';

const valid = {
  firstName: 'Grace',
  lastName: 'Hopper',
  email: 'grace@example.com',
  phoneNumber: '+12125550103',
  dob: '1970-12-09',
};

type FieldErrors = { errors: { field: string; message: string }[] };

describe('POST, PUT and DELETE /patients (admin)', () => {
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
  const admin = bearer(tokenFor('admin'));
  const post = (body: object) =>
    request(app.getHttpServer()).post('/patients').set(admin).send(body);
  const put = (id: string, body: object) =>
    request(app.getHttpServer()).put(`/patients/${id}`).set(admin).send(body);
  const del = (id: string) => request(app.getHttpServer()).delete(`/patients/${id}`).set(admin);
  const get = (id: string) => request(app.getHttpServer()).get(`/patients/${id}`).set(admin);
  const create = async (body: object = valid) => (await post(body).expect(201)).body as Patient;

  describe('create', () => {
    it('201 with Location: /patients/{id} and the stored patient', async () => {
      const res = await post(valid).expect(201);
      const patient = Patient.strict().parse(res.body);
      expect(res.headers['location']).toBe(`/patients/${patient.id}`);
      expect(patient).toMatchObject({ ...valid, version: 1 });
      await get(patient.id).expect(200);
    });

    it('normalizes the email (trimmed, lowercase)', async () => {
      const patient = await create({ ...valid, email: '  Grace.Hopper@Example.COM ' });
      expect(patient.email).toBe('grace.hopper@example.com');
    });

    it('a duplicate email differing only in case → 409 email_taken', async () => {
      await create();
      const res = await post({ ...valid, email: 'GRACE@example.com' }).expect(409);
      expect(res.body).toMatchObject({ errorCode: 'email_taken' });
      expect(JSON.stringify(res.body)).not.toContain('grace@');
    });
  });

  describe('bad input → 400', () => {
    it.each(['id', 'version', 'createdAt', 'createdById', 'nickname'])(
      'an unknown or server-owned key (%s) is refused, naming the key',
      async (key) => {
        const res = await post({ ...valid, [key]: 'x' }).expect(400);
        expect(res.body).toMatchObject({ errorCode: 'validation_failed' });
        expect(JSON.stringify((res.body as FieldErrors).errors)).toContain(key);
      },
    );

    it.each([
      ['a future date', '2999-01-01'],
      ['before 1900', '1899-12-31'],
      ['Feb 29 in a non-leap year', '2023-02-29'],
      ['a non-ISO format', '12/09/1970'],
    ])('dob: %s', async (_name, dob) => {
      const res = await post({ ...valid, dob }).expect(400);
      expect((res.body as FieldErrors).errors.map((e) => e.field)).toEqual(['dob']);
    });

    it.each([
      ['a phone that is not E.164', { phoneNumber: '212-555-0103' }, 'phoneNumber'],
      ['an invalid email', { email: 'grace@' }, 'email'],
      ['a blank first name', { firstName: '   ' }, 'firstName'],
      ['a 101-character last name', { lastName: 'x'.repeat(101) }, 'lastName'],
    ])('%s', async (_name, patch, field) => {
      const res = await post({ ...valid, ...patch }).expect(400);
      expect((res.body as FieldErrors).errors.map((e) => e.field)).toContain(field);
    });

    it('a PUT with a missing field (PUT is a full replace)', async () => {
      const { id } = await create();
      const { phoneNumber: _omitted, ...partial } = valid;
      const res = await put(id, partial).expect(400);
      expect((res.body as FieldErrors).errors.map((e) => e.field)).toEqual(['phoneNumber']);
    });
  });

  describe('update', () => {
    it('replaces the fields and bumps the version', async () => {
      const created = await create();
      const res = await put(created.id, { ...valid, phoneNumber: '+12125550199' }).expect(200);
      expect(res.body).toMatchObject({ id: created.id, phoneNumber: '+12125550199', version: 2 });
    });

    it('a unicode name round-trips', async () => {
      const { id } = await create();
      const unicode = { ...valid, firstName: 'Siobhán', lastName: 'Nguyễn-Ó Briain' };
      await put(id, unicode).expect(200);
      expect((await get(id).expect(200)).body).toMatchObject(unicode);
    });

    it('another patient’s email → 409 email_taken', async () => {
      await create();
      const other = await create({ ...valid, email: 'other@example.com' });
      const res = await put(other.id, valid).expect(409);
      expect(res.body).toMatchObject({ errorCode: 'email_taken' });
    });
  });

  describe('not found → 404', () => {
    const unknown = '11111111-1111-1111-1111-111111111111';

    it('a PUT to an unknown id', async () => {
      const res = await put(unknown, valid).expect(404);
      expect(res.body).toMatchObject({ errorCode: 'not_found' });
    });

    it('DELETE returns { ok: true }, then GET and a second DELETE are 404', async () => {
      const { id } = await create();
      await del(id).expect(200, { ok: true });
      await get(id).expect(404);
      await del(id).expect(404);
    });

    it('a DELETE with a malformed id is 400', async () => {
      await del('abc').expect(400);
    });
  });
});
