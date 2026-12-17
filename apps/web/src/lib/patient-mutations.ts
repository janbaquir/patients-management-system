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

type ListData = ListPatientsResponse | undefined;

/** Stops in-flight list refetches, so they can't overwrite the optimistic change. */
async function cancelLists(qc: QueryClient) {
  await qc.cancelQueries({ queryKey: patientKeys.lists() });
}

/**
 * Refetch once the last patients mutation settles, so overlapping writes don't flicker. Not
 * awaited: the mutation (and its toast) finishes when the server answers, not after the refetch.
 */
function settle(qc: QueryClient) {
  if (qc.isMutating({ mutationKey: patientKeys.all }) === 1) {
    void qc.invalidateQueries({ queryKey: patientKeys.all });
  }
}

const sameFields = (row: Patient, input: PatientInput) =>
  (Object.keys(input) as (keyof PatientInput)[]).every((key) => row[key] === input[key]);

// Each rollback undoes only its own change, so an older failing write can't revert newer ones.

interface CreateContext {
  tempId: string;
}

export function useCreatePatient() {
  const qc = useQueryClient();
  const dropTemp = (tempId: string, saved?: Patient) =>
    qc.setQueriesData<ListPatientsResponse>({ queryKey: patientKeys.lists() }, (old): ListData => {
      if (!old?.data.some((p) => p.id === tempId)) return old;
      return saved
        ? { ...old, data: old.data.map((p) => (p.id === tempId ? saved : p)) }
        : { ...old, data: old.data.filter((p) => p.id !== tempId), total: old.total - 1 };
    });
  return useMutation({
    mutationKey: patientMutationKeys.create,
    mutationFn: (input: PatientInput) => createPatient(input),
    onMutate: async (input): Promise<CreateContext> => {
      await cancelLists(qc);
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
      return { tempId: temp.id };
    },
    // The real row replaces the temp one at once, so its link works before the refetch lands.
    onSuccess: (saved, _input, context) => dropTemp(context.tempId, saved),
    onError: (_error, _input, context) => context && dropTemp(context.tempId),
    onSettled: () => settle(qc),
  });
}

export interface UpdateVariables {
  id: string;
  input: PatientInput;
}

interface UpdateContext {
  /** Each list's row and the detail as they were before this edit. */
  rows: { key: QueryKey; row: Patient }[];
  detail?: Patient;
}

export function useUpdatePatient() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: patientMutationKeys.update,
    mutationFn: ({ id, input }: UpdateVariables) => updatePatient(id, input),
    onMutate: async ({ id, input }): Promise<UpdateContext> => {
      await cancelLists(qc);
      await qc.cancelQueries({ queryKey: patientKeys.detail(id) });
      const rows: UpdateContext['rows'] = [];
      for (const [key, data] of qc.getQueriesData<ListPatientsResponse>({
        queryKey: patientKeys.lists(),
      })) {
        const row = data?.data.find((p) => p.id === id);
        if (!data || !row) continue;
        rows.push({ key, row });
        qc.setQueryData<ListPatientsResponse>(key, {
          ...data,
          data: data.data.map((p) => (p.id === id ? { ...p, ...input } : p)),
        });
      }
      const detail = qc.getQueryData<Patient>(patientKeys.detail(id));
      if (detail) qc.setQueryData<Patient>(patientKeys.detail(id), { ...detail, ...input });
      return { rows, detail };
    },
    onSuccess: (saved) => qc.setQueryData(patientKeys.detail(saved.id), saved),
    // Put each list's old row back only where it still shows this edit (not a newer one).
    onError: (_error, { id, input }, context) => {
      const showsThisEdit = (p: Patient) => p.id === id && sameFields(p, input);
      for (const { key, row } of context?.rows ?? []) {
        qc.setQueryData<ListPatientsResponse>(
          key,
          (old) => old && { ...old, data: old.data.map((p) => (showsThisEdit(p) ? row : p)) },
        );
      }
      const before = context?.detail;
      if (before) {
        qc.setQueryData<Patient>(
          patientKeys.detail(id),
          (old) => old && (showsThisEdit(old) ? before : old),
        );
      }
    },
    onSettled: () => settle(qc),
  });
}

interface DeleteContext {
  removed: { key: QueryKey; index: number; row: Patient }[];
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
    onMutate: async (id): Promise<DeleteContext> => {
      await cancelLists(qc);
      const removed: DeleteContext['removed'] = [];
      for (const [key, data] of qc.getQueriesData<ListPatientsResponse>({
        queryKey: patientKeys.lists(),
      })) {
        const index = data?.data.findIndex((p) => p.id === id) ?? -1;
        if (!data || index < 0) continue;
        removed.push({ key, index, row: data.data[index] as Patient });
        qc.setQueryData<ListPatientsResponse>(key, {
          ...data,
          data: data.data.filter((p) => p.id !== id),
          total: data.total - 1,
        });
      }
      return { removed };
    },
    onSuccess: (_result, id) => qc.removeQueries({ queryKey: patientKeys.detail(id) }),
    // Re-insert the row where it was, in the lists that held it (unless it's back already).
    onError: (_error, id, context) => {
      for (const { key, index, row } of context?.removed ?? []) {
        qc.setQueryData<ListPatientsResponse>(key, (old): ListData => {
          if (!old || old.data.some((p) => p.id === id)) return old;
          const data = [...old.data];
          data.splice(Math.min(index, data.length), 0, row);
          return { ...old, data, total: old.total + 1 };
        });
      }
    },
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
