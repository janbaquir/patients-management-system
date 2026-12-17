import type { Patient } from '@pms/contracts';
import type { PatientRow } from './patients.repository.js';

/** The only way a patient leaves the API: explicit fields, dob as YYYY-MM-DD, no audit columns. */
export function toPatient(row: PatientRow): Patient {
  return {
    id: row.id,
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email,
    phoneNumber: row.phoneNumber,
    dob: row.dob.toISOString().slice(0, 10),
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
