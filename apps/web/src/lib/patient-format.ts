import { parsePhoneNumberWithError } from 'libphonenumber-js';

const LOCALE = 'en-US';
const MONTHS_PER_YEAR = 12;

// Dates of birth are calendar dates: format them in UTC so no time zone shifts the day.
const dobFormat = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeZone: 'UTC' });
const timestampFormat = new Intl.DateTimeFormat(LOCALE, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export const formatDob = (isoDate: string) => dobFormat.format(new Date(isoDate));

export const formatTimestamp = (isoDateTime: string) =>
  timestampFormat.format(new Date(isoDateTime));

/**
 * Whole years between a date of birth and the viewer's local today, birthday not yet reached →
 * one less. The dob is a calendar date (its UTC parts); today is the viewer's calendar date, so
 * a baby born "today" east of UTC is 0, not -1.
 */
export function ageInYears(isoDate: string, today = new Date()): number {
  const dob = new Date(isoDate);
  const months =
    (today.getFullYear() - dob.getUTCFullYear()) * MONTHS_PER_YEAR +
    (today.getMonth() - dob.getUTCMonth());
  const birthdayPending = today.getDate() < dob.getUTCDate() ? 1 : 0;
  return Math.max(0, Math.floor((months - birthdayPending) / MONTHS_PER_YEAR));
}

/** "+14155550123" → "+1 415 555 0123"; anything unparseable is shown as stored. */
export function formatPhone(e164: string): string {
  try {
    return parsePhoneNumberWithError(e164).formatInternational();
  } catch {
    return e164;
  }
}

export const fullName = (p: { firstName: string; lastName: string }) =>
  `${p.firstName} ${p.lastName}`;
