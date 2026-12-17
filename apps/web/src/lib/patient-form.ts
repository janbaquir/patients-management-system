import { PATIENT_LIMITS, PatientInput } from '@pms/contracts';
import { type CountryCode, parsePhoneNumberWithError } from 'libphonenumber-js';
import { z } from 'zod';
import { formatPhone } from '@/lib/patient-format';

/** Numbers typed without a +country prefix are read as US numbers. */
const DEFAULT_PHONE_COUNTRY: CountryCode = 'US';

const PHONE_HINT = 'Enter a full phone number, with +country code if it is not a US number.';

/**
 * "(415) 555-0123" → "+14155550123". Undefined when the input isn't a possible number on its own:
 * too short or long, a non-US national number without +country code, an extension, or extra text.
 * Without this check "020 7946 0958" would be saved as the bogus "+102079460958".
 */
export function toE164(raw: string): string | undefined {
  try {
    const phone = parsePhoneNumberWithError(raw, {
      defaultCountry: DEFAULT_PHONE_COUNTRY,
      extract: false,
    });
    return phone.isPossible() && !phone.ext ? phone.number : undefined;
  } catch {
    return undefined;
  }
}

const REQUIRED = 'Required';
const required = () => z.string().trim().min(1, REQUIRED);

const phoneField = () =>
  required()
    .transform((raw, ctx) => {
      const e164 = toE164(raw);
      if (e164) return e164;
      ctx.issues.push({ code: 'custom', message: PHONE_HINT, input: raw });
      return z.NEVER;
    })
    .pipe(PatientInput.shape.phoneNumber);

/** The API's PatientInput, but the phone accepts any common formatting and blanks say "Required". */
export const PatientFormSchema = PatientInput.extend({
  email: required().pipe(PatientInput.shape.email),
  phoneNumber: phoneField(),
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
