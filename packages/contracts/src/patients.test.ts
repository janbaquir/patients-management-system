import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoginInput } from './auth.js';
import { ValidationMessage } from './errors.js';
import { ListPatientsQuery, PatientInput, SortField, SortOrder } from './patients.js';

const valid = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  phoneNumber: '+14155550123',
  dob: '1990-05-17',
};

const issueFields = (input: unknown) =>
  PatientInput.safeParse(input).error?.issues.map((i) => i.path.join('.')) ?? [];

const issueMessages = (result: { error?: { issues: { message: string }[] } }) =>
  result.error?.issues.map((i) => i.message) ?? [];

describe('PatientInput', () => {
  afterEach(() => vi.useRealTimers());

  it('accepts a valid patient', () => {
    expect(PatientInput.parse(valid)).toEqual(valid);
  });

  it.each(["O'Brien", 'Zoë', 'Nguyễn', 'Smith-Jones'])('accepts the name %s', (lastName) => {
    expect(PatientInput.safeParse({ ...valid, lastName }).success).toBe(true);
  });

  it('trims names and rejects blank or over-long ones', () => {
    expect(PatientInput.parse({ ...valid, firstName: '  Ada  ' }).firstName).toBe('Ada');
    expect(issueFields({ ...valid, firstName: '   ' })).toEqual(['firstName']);
    expect(issueFields({ ...valid, lastName: 'x'.repeat(101) })).toEqual(['lastName']);
  });

  it('trims and lowercases the email', () => {
    expect(PatientInput.parse({ ...valid, email: '  Ada@Example.COM ' }).email).toBe(
      'ada@example.com',
    );
    expect(issueFields({ ...valid, email: 'not-an-email' })).toEqual(['email']);
  });

  it('words a blank or bad email the same way for patients and sign-in', () => {
    for (const parse of [
      (email: string) => PatientInput.safeParse({ ...valid, email }),
      (email: string) => LoginInput.safeParse({ email, password: 'x' }),
    ]) {
      expect(issueMessages(parse('  '))).toEqual([ValidationMessage.Required]);
      expect(issueMessages(parse('grace@'))).toEqual([ValidationMessage.InvalidEmail]);
    }
  });

  it('requires E.164 phone numbers', () => {
    expect(issueFields({ ...valid, phoneNumber: '415-555-0123' })).toEqual(['phoneNumber']);
    expect(issueFields({ ...valid, phoneNumber: '+0123' })).toEqual(['phoneNumber']);
    expect(issueFields({ ...valid, phoneNumber: '+12' })).toEqual(['phoneNumber']); // too short
    expect(issueFields({ ...valid, phoneNumber: '+1234567890123456' })).toEqual(['phoneNumber']); // 16 digits
  });

  it('checks the calendar for dob', () => {
    expect(PatientInput.safeParse({ ...valid, dob: '2024-02-29' }).success).toBe(true);
    expect(issueFields({ ...valid, dob: '2023-02-29' })).toEqual(['dob']);
    expect(issueFields({ ...valid, dob: '1990-13-01' })).toEqual(['dob']);
    expect(issueFields({ ...valid, dob: '17/05/1990' })).toEqual(['dob']);
  });

  it('bounds dob between 1900-01-01 and the latest date on Earth', () => {
    vi.useFakeTimers({ now: new Date('2026-12-17T12:00:00Z') });
    expect(PatientInput.safeParse({ ...valid, dob: '1900-01-01' }).success).toBe(true);
    expect(issueFields({ ...valid, dob: '1899-12-31' })).toEqual(['dob']);
    expect(issueMessages(PatientInput.safeParse({ ...valid, dob: '1899-12-31' }))).toEqual([
      'Must be in 1900 or later',
    ]);
    expect(PatientInput.safeParse({ ...valid, dob: '2026-12-18' }).success).toBe(true); // already the 18th at UTC+14
    expect(issueFields({ ...valid, dob: '2026-12-19' })).toEqual(['dob']);
  });

  it('rejects control characters in names (Postgres rejects NUL)', () => {
    expect(issueFields({ ...valid, firstName: 'A\u0000' })).toEqual(['firstName']);
    expect(issueFields({ ...valid, lastName: 'B\u0007' })).toEqual(['lastName']);
  });

  it('rejects server-owned and unknown keys', () => {
    const result = PatientInput.safeParse({ ...valid, id: 'x', version: 3 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.code).toBe('unrecognized_keys');
  });
});

describe('ListPatientsQuery', () => {
  it('applies defaults', () => {
    expect(ListPatientsQuery.parse({})).toEqual({
      page: 1,
      limit: 10,
      sortBy: SortField.LastName,
      sortOrder: SortOrder.Asc,
    });
  });

  it('coerces numbers from the query string and bounds limit', () => {
    expect(ListPatientsQuery.parse({ page: '2', limit: '50' })).toMatchObject({
      page: 2,
      limit: 50,
    });
    expect(ListPatientsQuery.safeParse({ limit: '101' }).success).toBe(false);
    expect(ListPatientsQuery.safeParse({ page: '0' }).success).toBe(false);
  });

  it('treats a blank search as none and caps the terms', () => {
    expect(ListPatientsQuery.parse({ search: '   ' }).search).toBeUndefined();
    expect(ListPatientsQuery.safeParse({ search: 'a b c d e f' }).success).toBe(false);
  });

  it('treats tabs and newlines in the search as term separators', () => {
    expect(ListPatientsQuery.parse({ search: 'Ada\tLovelace\n' }).search).toBe('Ada Lovelace');
  });

  it('rejects control characters in the search', () => {
    expect(ListPatientsQuery.safeParse({ search: 'a\u0000' }).success).toBe(false);
  });

  it('only sorts by whitelisted fields', () => {
    expect(ListPatientsQuery.safeParse({ sortBy: 'email' }).success).toBe(false);
  });
});
