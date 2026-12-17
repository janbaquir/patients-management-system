import {
  DeletePatientResponse,
  type ListPatientsQuery,
  ListPatientsResponse,
  Patient,
  type PatientInput,
} from '@pms/contracts';
import { apiFetch } from '@/lib/api-client';
import { BffPath, bffPatientPath } from '@/lib/routes';

/** Normalized list params: the only thing a list query key is built from. */
export type ListParams = Pick<ListPatientsQuery, 'page' | 'limit' | 'sortBy' | 'sortOrder'> & {
  search?: string;
};

export const patientKeys = {
  all: ['patients'] as const,
  lists: () => [...patientKeys.all, 'list'] as const,
  list: (params: ListParams) => [...patientKeys.lists(), params] as const,
  detail: (id: string) => [...patientKeys.all, 'detail', id] as const,
};

export function listPatients(params: ListParams, signal?: AbortSignal) {
  const query = new URLSearchParams({
    page: String(params.page),
    limit: String(params.limit),
    sortBy: params.sortBy,
    sortOrder: params.sortOrder,
  });
  if (params.search) query.set('search', params.search);
  return apiFetch(`${BffPath.Patients}?${query.toString()}`, {
    schema: ListPatientsResponse,
    signal,
  });
}

export const getPatient = (id: string, signal?: AbortSignal) =>
  apiFetch(bffPatientPath(id), { schema: Patient, signal });

export const createPatient = (input: PatientInput) =>
  apiFetch(BffPath.Patients, { method: 'POST', body: input, schema: Patient });

export const updatePatient = (id: string, input: PatientInput) =>
  apiFetch(bffPatientPath(id), { method: 'PUT', body: input, schema: Patient });

export const deletePatient = (id: string) =>
  apiFetch(bffPatientPath(id), { method: 'DELETE', schema: DeletePatientResponse });
