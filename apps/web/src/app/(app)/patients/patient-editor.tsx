'use client';

import {
  ErrorCode,
  type FieldError,
  type Patient,
  type PatientInput,
  Permission,
  type Role,
  can,
} from '@pms/contracts';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api-client';
import { HttpStatus } from '@/lib/http-status';
import { EMPTY_FORM, type PatientFormValues, formValuesFrom } from '@/lib/patient-form';
import { fullName } from '@/lib/patient-format';
import { useCreatePatient, useDeletePatient, useUpdatePatient } from '@/lib/patient-mutations';
import { patientRoute } from '@/lib/routes';
import { DeletePatientDialog } from './delete-patient-dialog';
import { FormMode } from './patient-form-dialog';

// RHF, zod resolvers and libphonenumber load only when someone opens the form.
const PatientFormDialog = dynamic(
  () => import('./patient-form-dialog').then((m) => m.PatientFormDialog),
  { ssr: false },
);

const EMAIL_TAKEN_MESSAGE = 'This email is already in use.';
/** Long enough to read the reference and reach Retry. */
const ERROR_TOAST_MS = 10_000;

type FocusTarget = () => HTMLElement | null;

interface Draft {
  key: number;
  mode: FormMode;
  patient?: Patient;
  values: PatientFormValues;
  errors?: FieldError[];
  returnFocus?: FocusTarget;
}

interface PendingDelete {
  patient: Patient;
  returnFocus?: FocusTarget;
  /** Runs right after the user confirms (the details page leaves; the list stays). */
  onConfirmed?: () => void;
}

export interface PatientEditor {
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  openCreate: (returnFocus?: FocusTarget) => void;
  openEdit: (patient: Patient, returnFocus?: FocusTarget) => void;
  requestDelete: (request: PendingDelete) => void;
}

const EditorContext = createContext<PatientEditor | null>(null);

export function usePatientEditor(): PatientEditor {
  const editor = useContext(EditorContext);
  if (!editor) throw new Error('usePatientEditor needs a PatientEditorProvider');
  return editor;
}

/** 400 and 409 go back into the form; 401/403 are handled globally; the rest get a toast. */
function formErrors(error: unknown): FieldError[] | undefined {
  if (!(error instanceof ApiError)) return undefined;
  if (error.errorCode === ErrorCode.EmailTaken) {
    return [{ field: 'email', message: EMAIL_TAKEN_MESSAGE }];
  }
  if (
    error.status === (HttpStatus.BadRequest as number) ||
    error.status === (HttpStatus.Conflict as number)
  ) {
    return error.fieldErrors.length
      ? error.fieldErrors
      : [{ field: 'root', message: error.message }];
  }
  return undefined;
}

const handledGlobally = (error: unknown) =>
  error instanceof ApiError &&
  (error.status === (HttpStatus.Unauthorized as number) ||
    error.status === (HttpStatus.Forbidden as number));

function failureToast(message: string, error: unknown, retry: () => void) {
  if (handledGlobally(error)) return;
  const reference = error instanceof ApiError ? error.reference : undefined;
  toast.error(message, {
    description: reference ? `Reference ${reference}` : undefined,
    duration: ERROR_TOAST_MS,
    action: { label: 'Retry', onClick: retry },
  });
}

export const rowTrigger = (id: string) =>
  document.querySelector<HTMLElement>(`[data-row-actions="${CSS.escape(id)}"]`);

/**
 * Owns the create/edit/delete dialogs and the mutations behind them. It sits in the patients
 * layout, so it stays mounted when the details page navigates back to the list: toasts, Retry
 * and rollbacks still work after the page that started them is gone.
 */
export function PatientEditorProvider({
  role,
  children,
}: {
  role: Role;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const draftKey = useRef(0);
  const create = useCreatePatient();
  const update = useUpdatePatient();
  const remove = useDeletePatient();

  const openDraft = useCallback((next: Omit<Draft, 'key'>) => {
    draftKey.current += 1;
    setDraft({ ...next, key: draftKey.current });
  }, []);

  const submitCreate = useCallback(
    function submit(input: PatientInput) {
      create.mutate(input, {
        onSuccess: (created) =>
          toast.success('Patient created', {
            action: { label: 'View', onClick: () => router.push(patientRoute(created.id)) },
          }),
        onError: (error) => {
          const errors = formErrors(error);
          if (errors) openDraft({ mode: FormMode.Create, values: formValuesFrom(input), errors });
          else failureToast("Couldn't add the patient.", error, () => submit(input));
        },
      });
    },
    [create, openDraft, router],
  );

  const submitEdit = useCallback(
    function submit(patient: Patient, input: PatientInput, returnFocus?: FocusTarget) {
      update.mutate(
        { id: patient.id, input },
        {
          onSuccess: () => toast.success('Changes saved'),
          onError: (error) => {
            const errors = formErrors(error);
            if (errors) {
              openDraft({
                mode: FormMode.Edit,
                patient,
                values: formValuesFrom(input),
                errors,
                returnFocus,
              });
            } else if (
              error instanceof ApiError &&
              error.status === (HttpStatus.NotFound as number)
            ) {
              toast.error('This patient no longer exists.');
            } else {
              failureToast("Couldn't save. Your changes were undone.", error, () =>
                submit(patient, input, returnFocus),
              );
            }
          },
        },
      );
    },
    [update, openDraft],
  );

  const confirmDelete = useCallback(
    function confirm(patient: Patient) {
      remove.mutate(patient.id, {
        onSuccess: () => toast.success(`${fullName(patient)} deleted`),
        onError: (error) => {
          failureToast("Couldn't delete. The patient was restored.", error, () => confirm(patient));
          // The restored row renders on the next frame; put focus back on its menu button.
          requestAnimationFrame(() => rowTrigger(patient.id)?.focus());
        },
      });
    },
    [remove],
  );

  const editor = useMemo<PatientEditor>(
    () => ({
      canCreate: can(role, Permission.PatientsCreate),
      canUpdate: can(role, Permission.PatientsUpdate),
      canDelete: can(role, Permission.PatientsDelete),
      openCreate: (returnFocus) =>
        openDraft({ mode: FormMode.Create, values: EMPTY_FORM, returnFocus }),
      openEdit: (patient, returnFocus) =>
        openDraft({ mode: FormMode.Edit, patient, values: formValuesFrom(patient), returnFocus }),
      requestDelete: setPendingDelete,
    }),
    [role, openDraft],
  );

  return (
    <EditorContext value={editor}>
      {children}
      {draft && (
        <PatientFormDialog
          key={draft.key}
          mode={draft.mode}
          defaultValues={draft.values}
          serverErrors={draft.errors}
          returnFocus={draft.returnFocus}
          onClose={() => setDraft(null)}
          onSubmit={(input) => {
            setDraft(null);
            if (draft.mode === FormMode.Edit && draft.patient) {
              submitEdit(draft.patient, input, draft.returnFocus);
            } else {
              submitCreate(input);
            }
          }}
        />
      )}
      {pendingDelete && (
        <DeletePatientDialog
          patient={pendingDelete.patient}
          returnFocus={pendingDelete.returnFocus}
          onClose={() => setPendingDelete(null)}
          onConfirm={() => {
            setPendingDelete(null);
            confirmDelete(pendingDelete.patient);
            pendingDelete.onConfirmed?.();
          }}
        />
      )}
    </EditorContext>
  );
}
