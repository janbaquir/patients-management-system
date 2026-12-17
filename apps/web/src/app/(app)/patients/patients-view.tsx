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
import { Plus } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-client';
import { HttpStatus } from '@/lib/http-status';
import { EMPTY_FORM, type PatientFormValues, formValuesFrom } from '@/lib/patient-form';
import { fullName } from '@/lib/patient-format';
import { useCreatePatient, useDeletePatient, useUpdatePatient } from '@/lib/patient-mutations';
import { patientRoute } from '@/lib/routes';
import { DeletePatientDialog } from './delete-patient-dialog';
import { FormMode } from './patient-form-dialog';
import { PatientsTable } from './patients-table';

// RHF, zod resolvers and libphonenumber load only when someone opens the form.
const PatientFormDialog = dynamic(
  () => import('./patient-form-dialog').then((m) => m.PatientFormDialog),
  { ssr: false },
);

interface Draft {
  key: number;
  mode: FormMode;
  patient?: Patient;
  values: PatientFormValues;
  errors?: FieldError[];
}

/** 400 and 409 go back into the form; 401/403 are handled globally; the rest get a toast. */
function formErrors(error: unknown): FieldError[] | undefined {
  if (!(error instanceof ApiError)) return undefined;
  if (
    error.status === (HttpStatus.Conflict as number) &&
    error.errorCode === ErrorCode.EmailTaken
  ) {
    return [{ field: 'email', message: error.message }];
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

/** Long enough to read the reference and reach Retry. */
const ERROR_TOAST_MS = 10_000;

function failureToast(message: string, error: unknown, retry: () => void) {
  if (handledGlobally(error)) return;
  const reference = error instanceof ApiError ? error.reference : undefined;
  toast.error(message, {
    description: reference ? `Reference ${reference}` : undefined,
    duration: ERROR_TOAST_MS,
    action: { label: 'Retry', onClick: retry },
  });
}

const rowTrigger = (id: string) =>
  document.querySelector<HTMLElement>(`[data-row-actions="${CSS.escape(id)}"]`);

export function PatientsView({ role }: { role: Role }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [toDelete, setToDelete] = useState<Patient | null>(null);
  const draftKey = useRef(0);
  const addButton = useRef<HTMLButtonElement>(null);
  const create = useCreatePatient();
  const update = useUpdatePatient();
  const remove = useDeletePatient();
  const canCreate = can(role, Permission.PatientsCreate);

  const openDraft = useCallback((next: Omit<Draft, 'key'>) => {
    draftKey.current += 1;
    setDraft({ ...next, key: draftKey.current });
  }, []);

  const openCreate = useCallback(
    () => openDraft({ mode: FormMode.Create, values: EMPTY_FORM }),
    [openDraft],
  );
  const openEdit = useCallback(
    (patient: Patient) =>
      openDraft({ mode: FormMode.Edit, patient, values: formValuesFrom(patient) }),
    [openDraft],
  );

  function submitCreate(input: PatientInput) {
    create.mutate(input, {
      onSuccess: (created) =>
        toast.success('Patient created', {
          action: { label: 'View', onClick: () => router.push(patientRoute(created.id)) },
        }),
      onError: (error) => {
        const errors = formErrors(error);
        if (errors) openDraft({ mode: FormMode.Create, values: formValuesFrom(input), errors });
        else failureToast("Couldn't add the patient.", error, () => submitCreate(input));
      },
    });
  }

  function submitEdit(patient: Patient, input: PatientInput) {
    update.mutate(
      { id: patient.id, input },
      {
        onSuccess: () => toast.success('Changes saved'),
        onError: (error) => {
          const errors = formErrors(error);
          if (errors)
            openDraft({ mode: FormMode.Edit, patient, values: formValuesFrom(input), errors });
          else if (error instanceof ApiError && error.status === (HttpStatus.NotFound as number))
            toast.error('This patient no longer exists.');
          else
            failureToast("Couldn't save. Your changes were undone.", error, () =>
              submitEdit(patient, input),
            );
        },
      },
    );
  }

  function confirmDelete(patient: Patient) {
    setToDelete(null);
    remove.mutate(patient.id, {
      onSuccess: () => toast.success(`${fullName(patient)} deleted`),
      onError: (error) => {
        failureToast("Couldn't delete. The patient was restored.", error, () =>
          confirmDelete(patient),
        );
        // The restored row renders on the next frame; put focus back on its menu button.
        requestAnimationFrame(() => rowTrigger(patient.id)?.focus());
      },
    });
  }

  /** After a delete the row is gone: focus the next row's actions, else the previous, else Add. */
  function focusAfterDelete(id: string): HTMLElement | null {
    const triggers = [...document.querySelectorAll<HTMLElement>('[data-row-actions]')];
    const index = triggers.findIndex((el) => el.dataset['rowActions'] === id);
    return triggers[index + 1] ?? triggers[index - 1] ?? addButton.current;
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Patients</h1>
        {canCreate && (
          <Button ref={addButton} onClick={openCreate} className="h-11 md:h-9">
            <Plus aria-hidden />
            Add patient
          </Button>
        )}
      </div>
      <PatientsTable
        role={role}
        onEdit={openEdit}
        onDelete={setToDelete}
        onAdd={canCreate ? openCreate : undefined}
      />
      {draft && (
        <PatientFormDialog
          key={draft.key}
          mode={draft.mode}
          defaultValues={draft.values}
          serverErrors={draft.errors}
          returnFocus={() => (draft.patient ? rowTrigger(draft.patient.id) : addButton.current)}
          onClose={() => setDraft(null)}
          onSubmit={(input) => {
            setDraft(null);
            if (draft.mode === FormMode.Edit && draft.patient) submitEdit(draft.patient, input);
            else submitCreate(input);
          }}
        />
      )}
      {toDelete && (
        <DeletePatientDialog
          patient={toDelete}
          returnFocus={() => focusAfterDelete(toDelete.id)}
          onClose={() => setToDelete(null)}
          onConfirm={() => confirmDelete(toDelete)}
        />
      )}
    </>
  );
}
