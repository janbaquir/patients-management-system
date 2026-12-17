import type { ListPatientsResponse, Patient, PatientInput } from '@pms/contracts';
import {
  type QueryClient,
  type QueryKey,
  useMutation,
  useMutationState,
  useQueryClient,
} from '@tanstack/react-query';
import { ApiError } from '@/lib/api-client';
import { HttpStatus } from '@/lib/http-status';
import { createPatient, deletePatient, patientKeys, updatePatient } from '@/lib/patients-api';

/** Optimistic rows live only in the cache until the server answers. */
export const TEMP_ID_PREFIX = 'temp-';
export const isTempId = (id: string) => id.startsWith(TEMP_ID_PREFIX);
let tempSequence = 0;

export const patientMutationKeys = {
  create: [...patientKeys.all, 'create'] as const,
  update: [...patientKeys.all, 'update'] as const,
  delete: [...patientKeys.all, 'delete'] as const,
};

type ListSnapshot = [QueryKey, ListPatientsResponse | undefined][];
interface Snapshot {
  lists: ListSnapshot;
  detail?: Patient;
}

async function snapshotLists(qc: QueryClient): Promise<ListSnapshot> {
  await qc.cancelQueries({ queryKey: patientKeys.lists() });
  return qc.getQueriesData<ListPatientsResponse>({ queryKey: patientKeys.lists() });
}

function restore(qc: QueryClient, snapshot: Snapshot | undefined, id?: string) {
  if (!snapshot) return;
  for (const [key, data] of snapshot.lists) qc.setQueryData(key, data);
  if (id && snapshot.detail) qc.setQueryData(patientKeys.detail(id), snapshot.detail);
}

/** Refetch once the last patients mutation settles, so overlapping writes don't flicker. */
async function settle(qc: QueryClient) {
  if (qc.isMutating({ mutationKey: patientKeys.all }) === 1) {
    await qc.invalidateQueries({ queryKey: patientKeys.all });
  }
}

export function useCreatePatient() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: patientMutationKeys.create,
    mutationFn: (input: PatientInput) => createPatient(input),
    onMutate: async (input): Promise<Snapshot> => {
      const lists = await snapshotLists(qc);
      const now = new Date().toISOString();
      const temp: Patient = {
        ...input,
        id: `${TEMP_ID_PREFIX}${++tempSequence}`,
        version: 0,
        createdAt: now,
        updatedAt: now,
      };
      // Only the list on screen gets the temp row; other cached pages refetch on settle.
      for (const query of qc
        .getQueryCache()
        .findAll({ queryKey: patientKeys.lists(), type: 'active' })) {
        qc.setQueryData<ListPatientsResponse>(
          query.queryKey,
          (old) => old && { ...old, data: [temp, ...old.data], total: old.total + 1 },
        );
      }
      return { lists };
    },
    onError: (_error, _input, snapshot) => restore(qc, snapshot),
    onSettled: () => settle(qc),
  });
}

export interface UpdateVariables {
  id: string;
  input: PatientInput;
}

export function useUpdatePatient() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: patientMutationKeys.update,
    mutationFn: ({ id, input }: UpdateVariables) => updatePatient(id, input),
    onMutate: async ({ id, input }): Promise<Snapshot> => {
      const lists = await snapshotLists(qc);
      await qc.cancelQueries({ queryKey: patientKeys.detail(id) });
      const detail = qc.getQueryData<Patient>(patientKeys.detail(id));
      qc.setQueriesData<ListPatientsResponse>(
        { queryKey: patientKeys.lists() },
        (old) =>
          old && { ...old, data: old.data.map((p) => (p.id === id ? { ...p, ...input } : p)) },
      );
      if (detail) qc.setQueryData(patientKeys.detail(id), { ...detail, ...input });
      return { lists, detail };
    },
    onSuccess: (saved) => qc.setQueryData(patientKeys.detail(saved.id), saved),
    onError: (_error, { id }, snapshot) => restore(qc, snapshot, id),
    onSettled: () => settle(qc),
  });
}

export function useDeletePatient() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: patientMutationKeys.delete,
    // Already gone (another tab, a retried request) is the outcome the user asked for.
    mutationFn: (id: string) =>
      deletePatient(id).catch((error: unknown) => {
        if (error instanceof ApiError && error.status === (HttpStatus.NotFound as number)) {
          return { ok: true } as const;
        }
        throw error;
      }),
    onMutate: async (id): Promise<Snapshot> => {
      const lists = await snapshotLists(qc);
      qc.setQueriesData<ListPatientsResponse>({ queryKey: patientKeys.lists() }, (old) =>
        old?.data.some((p) => p.id === id)
          ? { ...old, data: old.data.filter((p) => p.id !== id), total: old.total - 1 }
          : old,
      );
      return { lists };
    },
    onSuccess: (_result, id) => qc.removeQueries({ queryKey: patientKeys.detail(id) }),
    onError: (_error, _id, snapshot) => restore(qc, snapshot),
    onSettled: () => settle(qc),
  });
}

/** True while an edit of this patient is in flight (temp rows are always saving). */
export function useIsSaving(id: string): boolean {
  const pendingIds = useMutationState({
    filters: { mutationKey: patientMutationKeys.update, status: 'pending' },
    select: (mutation) => (mutation.state.variables as UpdateVariables | undefined)?.id,
  });
  return isTempId(id) || pendingIds.includes(id);
}
