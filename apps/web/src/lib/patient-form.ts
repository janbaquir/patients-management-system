import { PATIENT_LIMITS, PatientInput, ValidationMessage } from '@pms/contracts';
import { type CountryCode, parsePhoneNumberWithError } from 'libphonenumber-js';
import { z } from 'zod';
import { formatPhone } from '@/lib/patient-format';

/** Numbers typed without a +country prefix are read as US numbers. */
const DEFAULT_PHONE_COUNTRY: CountryCode = 'US';

const PHONE_HINT = 'Enter a full phone number, with +country code if it is not a US number';

/** Invisible Unicode format characters (bidi marks, LRM) that contact apps add on copy. */
const FORMAT_CHARACTERS = /\p{Cf}/gu;
const PHONE_SEPARATORS = /[\s().-]/g;
const INTERNATIONAL_PREFIX = '+';

/**
 * "(415) 555-0123" → "+14155550123". A number typed with its +country code is the user's explicit
 * choice: it is only stripped of separators and the API's E.164 rule judges it, so the form
 * accepts exactly what the API accepts. A national number is read as US and must be possible on
 * its own: undefined when it is too short or long, has an extension or extra text. Without that
 * check "020 7946 0958" would be saved as the bogus "+102079460958".
 */
export function toE164(raw: string): string | undefined {
  const cleaned = raw.replace(FORMAT_CHARACTERS, '').trim();
  if (cleaned.startsWith(INTERNATIONAL_PREFIX)) return cleaned.replace(PHONE_SEPARATORS, '');
  try {
    const phone = parsePhoneNumberWithError(cleaned, {
      defaultCountry: DEFAULT_PHONE_COUNTRY,
      extract: false,
    });
    return phone.isPossible() && !phone.ext ? phone.number : undefined;
  } catch {
    return undefined;
  }
}

const required = () => z.string().trim().min(1, ValidationMessage.Required);

/** A date input reads "" until all its parts are filled in, so a blank may be a partial date. */
const DOB_INCOMPLETE = 'Enter a complete date of birth';

const phoneField = () =>
  required()
    .transform((raw, ctx) => {
      const e164 = toE164(raw);
      if (e164) return e164;
      ctx.issues.push({ code: 'custom', message: PHONE_HINT, input: raw });
      return z.NEVER;
    })
    .pipe(PatientInput.shape.phoneNumber);

/** The API's PatientInput, but the phone accepts any common formatting and a blank dob says why. */
export const PatientFormSchema = PatientInput.extend({
  phoneNumber: phoneField(),
  dob: z.string().trim().min(1, DOB_INCOMPLETE).pipe(PatientInput.shape.dob),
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
