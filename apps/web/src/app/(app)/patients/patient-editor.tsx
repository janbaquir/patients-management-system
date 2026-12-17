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

const EMAIL_TAKEN_MESSAGE = 'This email is already in use';
const CLOSE_FORM_FIRST = 'Close the open form first, then press Fix';
/**
 * A failure toast with Retry or Fix holds the only copy of what the user typed, so it stays until
 * the user acts on it or closes it (the Toaster has a close button).
 */
const STICKY_TOAST_DURATION = Number.POSITIVE_INFINITY;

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
  /** Cancel or Escape: back to where the user came from. */
  returnFocus?: FocusTarget;
  /** After a confirmed delete, when the opener is gone (defaults to returnFocus). */
  focusAfterDelete?: FocusTarget;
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

// Toast copy, one rule for every toast: the title is "<name> added/updated/deleted" or "Couldn't
// add/update/delete <name>", details go on the lines below it, and no line ends with a period.

/** A toast's lines under the title: what happened to the data, then the reference to quote. */
function toastDescription(detail?: string, reference?: string): React.ReactNode {
  if (!detail && !reference) return undefined;
  return (
    <>
      {detail && <span className="block">{detail}</span>}
      {reference && (
        <span className="block">
          Reference: <code className="font-mono">{reference}</code>
        </span>
      )}
    </>
  );
}

function failureToast(title: string, error: unknown, retry: () => void, detail?: string) {
  if (handledGlobally(error)) return;
  const reference = error instanceof ApiError ? error.reference : undefined;
  toast.error(title, {
    description: toastDescription(detail, reference),
    duration: STICKY_TOAST_DURATION,
    action: { label: 'Retry', onClick: retry },
  });
}

export const ROW_ACTIONS_SELECTOR = '[data-row-actions]';
export const rowTrigger = (id: string) =>
  document.querySelector<HTMLElement>(`[data-row-actions="${CSS.escape(id)}"]`);

/** Frames to wait for a restored row to render before giving up on moving focus to it. */
const FOCUS_RESTORE_FRAMES = 10;

/**
 * After a failed delete, focus the restored row, but only if the user hasn't moved on: focus is
 * still on the page body or on the element the confirmed delete sent it to.
 */
function focusRestoredRow(
  id: string,
  landing: HTMLElement | null,
  framesLeft = FOCUS_RESTORE_FRAMES,
) {
  requestAnimationFrame(() => {
    const active = document.activeElement;
    const untouched = !active || active === document.body || active === landing;
    if (!untouched) return;
    const trigger = rowTrigger(id);
    if (trigger) trigger.focus();
    else if (framesLeft > 0) focusRestoredRow(id, landing, framesLeft - 1);
  });
}

const REJECTED_SAVE_DETAIL = 'Some fields need a fix';
/** The list refetches in its own sort order, so a new patient may land on another page. */
const CREATED_DETAIL = 'Listed in sort order, maybe on another page';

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
  const [draft, setDraftState] = useState<Draft | null>(null);
  const [pendingDelete, setPendingDeleteState] = useState<PendingDelete | null>(null);
  const draftKey = useRef(0);
  // Mirrors of the dialog state, readable from promise callbacks without waiting for a render.
  const draftOpen = useRef(false);
  const deleteOpen = useRef(false);
  const setDraft = useCallback((next: Draft | null) => {
    draftOpen.current = next !== null;
    setDraftState(next);
  }, []);
  const setPendingDelete = useCallback((next: PendingDelete | null) => {
    deleteOpen.current = next !== null;
    setPendingDeleteState(next);
  }, []);
  // mutateAsync, not mutate(vars, callbacks): the hooks share one observer per kind, and a second
  // mutate() call drops the first call's callbacks. Each promise belongs to its own mutation.
  const { mutateAsync: createAsync } = useCreatePatient();
  const { mutateAsync: updateAsync } = useUpdatePatient();
  const { mutateAsync: removeAsync } = useDeletePatient();

  const openDraft = useCallback(
    (next: Omit<Draft, 'key'>) => {
      draftKey.current += 1;
      setDraft({ ...next, key: draftKey.current });
    },
    [setDraft],
  );

  // A save rejected with field errors reopens its form, unless another dialog is open by now:
  // then a toast offers to reopen it, so neither the open dialog nor the rejected input is lost.
  const reopenRejected = useCallback(
    (next: Omit<Draft, 'key'>, title: string) => {
      const dialogOpen = () => draftOpen.current || deleteOpen.current;
      if (!dialogOpen()) {
        openDraft(next);
        return;
      }
      toast.error(title, {
        description: toastDescription(REJECTED_SAVE_DETAIL),
        duration: STICKY_TOAST_DURATION,
        action: {
          label: 'Fix',
          onClick: (event) => {
            // Opening it now would replace the dialog that is still open (and its input): the
            // toast stays until that dialog is closed, and says so.
            if (dialogOpen()) {
              event.preventDefault();
              toast.info(CLOSE_FORM_FIRST);
            } else openDraft(next);
          },
        },
      });
    },
    [openDraft],
  );

  const submitCreate = useCallback(
    function submit(input: PatientInput) {
      createAsync(input).then(
        (created) =>
          toast.success(`${fullName(created)} added`, {
            description: toastDescription(CREATED_DETAIL),
            action: { label: 'View', onClick: () => router.push(patientRoute(created.id)) },
          }),
        (error: unknown) => {
          const title = `Couldn't add ${fullName(input)}`;
          const errors = formErrors(error);
          if (errors) {
            reopenRejected({ mode: FormMode.Create, values: formValuesFrom(input), errors }, title);
          } else failureToast(title, error, () => submit(input));
        },
      );
    },
    [createAsync, reopenRejected, router],
  );

  const submitEdit = useCallback(
    function submit(patient: Patient, input: PatientInput, returnFocus?: FocusTarget) {
      updateAsync({ id: patient.id, input }).then(
        (saved) => toast.success(`${fullName(saved)} updated`),
        (error: unknown) => {
          // The row goes back to the old name, so failures name the patient as they were.
          const title = `Couldn't update ${fullName(patient)}`;
          const errors = formErrors(error);
          if (errors) {
            reopenRejected(
              { mode: FormMode.Edit, patient, values: formValuesFrom(input), errors, returnFocus },
              title,
            );
          } else if (
            error instanceof ApiError &&
            error.status === (HttpStatus.NotFound as number)
          ) {
            toast.error(`${fullName(patient)} no longer exists`);
          } else {
            failureToast(
              title,
              error,
              () => submit(patient, input, returnFocus),
              'Your changes were undone',
            );
          }
        },
      );
    },
    [updateAsync, reopenRejected],
  );

  const confirmDelete = useCallback(
    function confirm(patient: Patient, landing: HTMLElement | null = null) {
      removeAsync(patient.id).then(
        () => toast.success(`${fullName(patient)} deleted`),
        (error: unknown) => {
          failureToast(
            `Couldn't delete ${fullName(patient)}`,
            error,
            () => confirm(patient),
            'The patient was restored',
          );
          focusRestoredRow(patient.id, landing);
        },
      );
    },
    [removeAsync],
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
    [role, openDraft, setPendingDelete],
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
          focusAfterDelete={pendingDelete.focusAfterDelete}
          onClose={() => setPendingDelete(null)}
          onConfirm={() => {
            // Resolved now, while the row is still there: the dialog focuses this same element.
            const target = pendingDelete.focusAfterDelete ?? pendingDelete.returnFocus;
            setPendingDelete(null);
            confirmDelete(pendingDelete.patient, target?.() ?? null);
            pendingDelete.onConfirmed?.();
          }}
        />
      )}
    </EditorContext>
  );
}
