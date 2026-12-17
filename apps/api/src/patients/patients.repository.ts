import type { ListPatientsQuery, PatientInput } from '@pms/contracts';
import type { Actor } from '../auth/decorators.js';
import type { Patient as PatientRow } from '../generated/prisma/client.js';

export type { PatientRow };

/**
 * Data access for patients. Implementations: Prisma (real), Chaos (simulated faults) and
 * Resilient (timeout and circuit breaker), chained by a DI factory. The optional signal is the
 * timeout policy's; the chaos delay honors it. Prisma can't cancel a query, so the database side
 * relies on statement_timeout instead.
 */
export interface PatientsRepository {
  list(
    actor: Actor,
    query: ListPatientsQuery,
    signal?: AbortSignal,
  ): Promise<{ rows: PatientRow[]; total: number }>;
  findById(actor: Actor, id: string, signal?: AbortSignal): Promise<PatientRow | null>;
  create(actor: Actor, input: PatientInput, signal?: AbortSignal): Promise<PatientRow>;
  /** Null when no row matched the id within the actor's scope. */
  update(
    actor: Actor,
    id: string,
    input: PatientInput,
    signal?: AbortSignal,
  ): Promise<PatientRow | null>;
  /** False when no row matched the id within the actor's scope. */
  delete(actor: Actor, id: string, signal?: AbortSignal): Promise<boolean>;
}

export const PATIENTS_REPOSITORY = Symbol('PatientsRepository');
