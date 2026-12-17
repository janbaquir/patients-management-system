import { PATIENT_LIMITS, PatientInput } from '@pms/contracts';
import { type CountryCode, parsePhoneNumberWithError } from 'libphonenumber-js';
import { z } from 'zod';
import { formatPhone } from '@/lib/patient-format';

/** Numbers typed without a +country prefix are read as US numbers. */
const DEFAULT_PHONE_COUNTRY: CountryCode = 'US';

/** "(415) 555-0123" → "+14155550123"; unparseable input passes through for the E.164 check to reject. */
export function toE164(raw: string): string {
  try {
    return parsePhoneNumberWithError(raw, DEFAULT_PHONE_COUNTRY).number;
  } catch {
    return raw.trim();
  }
}

const REQUIRED = 'Required';
const required = () => z.string().trim().min(1, REQUIRED);

/** The API's PatientInput, but the phone accepts any common formatting and blanks say "Required". */
export const PatientFormSchema = PatientInput.extend({
  email: required().pipe(PatientInput.shape.email),
  phoneNumber: required().transform(toE164).pipe(PatientInput.shape.phoneNumber),
  dob: required().pipe(PatientInput.shape.dob),
});
export type PatientFormValues = z.input<typeof PatientFormSchema>;

export const EMPTY_FORM: PatientFormValues = {
  firstName: '',
  lastName: '',
  email: '',
  phoneNumber: '',
  dob: '',
};

/** A saved patient or a rejected submission, back into the form (phone shown formatted). */
export const formValuesFrom = (p: PatientInput): PatientFormValues => ({
  firstName: p.firstName,
  lastName: p.lastName,
  email: p.email,
  phoneNumber: formatPhone(p.phoneNumber),
  dob: p.dob,
});

export const DOB_MIN = PATIENT_LIMITS.minDob;
