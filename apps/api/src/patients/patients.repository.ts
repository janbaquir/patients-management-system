import type { ListPatientsQuery } from '@pms/contracts';
import type { Actor } from '../auth/decorators.js';
import type { Patient as PatientRow } from '../generated/prisma/client.js';

export type { PatientRow };

/**
 * Data access for patients. Implementations: Prisma (real), Chaos (simulated faults) and
 * Resilient (timeout and circuit breaker), chained by a DI factory.
 */
export interface PatientsRepository {
  list(actor: Actor, query: ListPatientsQuery): Promise<{ rows: PatientRow[]; total: number }>;
  findById(actor: Actor, id: string): Promise<PatientRow | null>;
}

export const PATIENTS_REPOSITORY = Symbol('PatientsRepository');
