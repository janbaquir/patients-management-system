import { z } from 'zod';
import { ValidationMessage } from './errors.js';

/** Limits the API, the database CHECKs and the web form all agree on. */
export const PATIENT_LIMITS = {
  nameMaxLength: 100,
  emailMaxLength: 254,
  /** Earliest accepted date of birth (ISO). The migration's CHECK uses the same date. */
  minDob: '1900-01-01',
} as const;

export const LIST_LIMITS = {
  defaultPage: 1,
  defaultLimit: 10,
  maxLimit: 100,
  searchMaxLength: 100,
  searchMaxTerms: 5,
  /** A search term with at least this many digits also matches phone numbers. */
  phoneSearchMinDigits: 3,
} as const;

/** E.164: "+", a non-zero country digit, 8 to 15 digits in all. The migration's CHECK matches. */
export const E164_PATTERN = /^\+[1-9]\d{7,14}$/;

/** C0 control characters (U+0000-U+001F) and DEL: Postgres rejects NUL in text, and none belong in a name or search. */
const LAST_C0_CONTROL = 0x1f;
const DELETE_CHARACTER = 0x7f;
const hasNoControlCharacters = (s: string) =>
  ![...s].some((c) => {
    const code = c.charCodeAt(0);
    return code <= LAST_C0_CONTROL || code === DELETE_CHARACTER;
  });
const CONTROL_CHARACTERS_MESSAGE = 'Contains characters that are not allowed';

const SEARCH_TERM_SEPARATOR = /\s+/g;

/** The furthest time zone ahead of UTC, so a birth "today" is valid in every time zone. */
const MAX_UTC_OFFSET_HOURS = 14;
const MS_PER_HOUR = 60 * 60 * 1000;

const name = z
  .string()
  .trim()
  .min(1, ValidationMessage.Required)
  .max(PATIENT_LIMITS.nameMaxLength, `At most ${PATIENT_LIMITS.nameMaxLength} characters`)
  .refine(hasNoControlCharacters, CONTROL_CHARACTERS_MESSAGE);

const ISO_DATE_LENGTH = 'YYYY-MM-DD'.length;
const ISO_YEAR_LENGTH = 'YYYY'.length;

/** The year of the earliest accepted dob, for messages and hints (the inputs show no ISO dates). */
export const MIN_DOB_YEAR = PATIENT_LIMITS.minDob.slice(0, ISO_YEAR_LENGTH);

/** A Date as its UTC calendar date, YYYY-MM-DD (how dob is exchanged). */
export const toIsoDate = (date: Date): string => date.toISOString().slice(0, ISO_DATE_LENGTH);

/** YYYY-MM-DD as UTC midnight, the value a Postgres DATE column round-trips. */
export const fromIsoDate = (isoDate: string): Date => new Date(`${isoDate}T00:00:00.000Z`);

/** Latest calendar date anywhere on Earth, as YYYY-MM-DD. */
function latestDateOnEarth(now = Date.now()): string {
  return toIsoDate(new Date(now + MAX_UTC_OFFSET_HOURS * MS_PER_HOUR));
}

/** Trimmed, lowercased email; the one normalization the API, the seed and the forms share. */
export const Email = z
  .string()
  .trim()
  .min(1, ValidationMessage.Required)
  .toLowerCase()
  .max(PATIENT_LIMITS.emailMaxLength, `At most ${PATIENT_LIMITS.emailMaxLength} characters`)
  .pipe(z.email(ValidationMessage.InvalidEmail));

export const PatientInput = z.strictObject({
  firstName: name,
  lastName: name,
  email: Email,
  phoneNumber: z.string().trim().regex(E164_PATTERN, 'Use international format, e.g. +14155550123'),
  // z.iso.date() checks the calendar (Feb 29 only in leap years); the bounds compare ISO strings.
  dob: z.iso
    .date({ error: 'Use the format YYYY-MM-DD', abort: true })
    .refine((d) => d >= PATIENT_LIMITS.minDob, `Must be in ${MIN_DOB_YEAR} or later`)
    .refine((d) => d <= latestDateOnEarth(), 'Cannot be in the future'),
});
export type PatientInput = z.infer<typeof PatientInput>;

export const Patient = z.object({
  id: z.guid(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string(),
  phoneNumber: z.string(),
  dob: z.iso.date(),
  version: z.number().int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Patient = z.infer<typeof Patient>;

export enum SortField {
  LastName = 'lastName',
  FirstName = 'firstName',
  Dob = 'dob',
  CreatedAt = 'createdAt',
}
export const SORTABLE: readonly SortField[] = Object.values(SortField);

export enum SortOrder {
  Asc = 'asc',
  Desc = 'desc',
}

export const ListPatientsQuery = z.object({
  page: z.coerce.number().int().min(1).default(LIST_LIMITS.defaultPage),
  limit: z.coerce.number().int().min(1).max(LIST_LIMITS.maxLimit).default(LIST_LIMITS.defaultLimit),
  search: z
    .string()
    .trim()
    .max(LIST_LIMITS.searchMaxLength, `At most ${LIST_LIMITS.searchMaxLength} characters`)
    // Tabs and newlines (pasted text) separate terms like spaces do; other control characters fail.
    .transform((s) => s.replace(SEARCH_TERM_SEPARATOR, ' '))
    .refine(hasNoControlCharacters, CONTROL_CHARACTERS_MESSAGE)
    .refine(
      (s) => searchTerms(s).length <= LIST_LIMITS.searchMaxTerms,
      `At most ${LIST_LIMITS.searchMaxTerms} search terms`,
    )
    .transform((s) => (s === '' ? undefined : s))
    .optional(),
  sortBy: z.enum(SortField).default(SortField.LastName),
  sortOrder: z.enum(SortOrder).default(SortOrder.Asc),
});
export type ListPatientsQuery = z.infer<typeof ListPatientsQuery>;

export const ListPatientsResponse = z.object({
  data: z.array(Patient),
  page: z.number().int(),
  limit: z.number().int(),
  total: z.number().int(),
});
export type ListPatientsResponse = z.infer<typeof ListPatientsResponse>;

export const PatientId = z.guid();

/** Splits a search string into its whitespace-separated terms (the API ANDs them). */
export function searchTerms(search: string | undefined): string[] {
  return search?.split(SEARCH_TERM_SEPARATOR).filter(Boolean) ?? [];
}

/** DELETE /patients/:id answers 200 with this body (an already-deleted id is a 404). */
export const DeletePatientResponse = z.object({ ok: z.literal(true) });
export type DeletePatientResponse = z.infer<typeof DeletePatientResponse>;
