'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { type FieldError as ApiFieldError, MIN_DOB_YEAR, type PatientInput } from '@pms/contracts';
import { useEffect, useId } from 'react';
import { type FieldPath, useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { DOB_MIN, PatientFormSchema, type PatientFormValues } from '@/lib/patient-form';

export enum FormMode {
  Create = 'create',
  Edit = 'edit',
}

const COPY = {
  [FormMode.Create]: { title: 'Add patient', submit: 'Add patient' },
  [FormMode.Edit]: { title: 'Edit patient', submit: 'Save changes' },
} as const;

interface FieldSpec {
  name: FieldPath<PatientFormValues>;
  label: string;
  type: string;
  inputMode?: 'tel' | 'email';
  /** An example value; the label stays the field's name (a placeholder never replaces it). */
  placeholder?: string;
  /** A short format hint under the field, linked with aria-describedby. */
  hint?: string;
}

const FIELDS: FieldSpec[] = [
  {
    name: 'firstName',
    label: 'First name',
    type: 'text',
    placeholder: 'e.g. Ada',
  },
  {
    name: 'lastName',
    label: 'Last name',
    type: 'text',
    placeholder: 'e.g. Lovelace',
  },
  {
    name: 'email',
    label: 'Email',
    type: 'email',
    inputMode: 'email',
    placeholder: 'name@example.com',
  },
  {
    name: 'phoneNumber',
    label: 'Phone',
    type: 'tel',
    inputMode: 'tel',
    placeholder: '(415) 555-0123',
    hint: 'Non-US numbers start with + and the country code.',
  },
  {
    name: 'dob',
    label: 'Date of birth',
    type: 'date',
    hint: `From ${MIN_DOB_YEAR} to today.`,
  },
];
const FIELD_NAMES = new Set<string>(FIELDS.map((f) => f.name));

/** The RHF error type of a message the API sent back, as opposed to the form's own checks. */
const SERVER_ERROR = 'server';

/** Why the dialog is open again after a rejected save (400/409), or the usual note. */
function describe(serverErrors: ApiFieldError[] | undefined): string {
  if (!serverErrors?.length) return 'All fields are required.';
  const fields = serverErrors.filter((e) => FIELD_NAMES.has(e.field)).length;
  if (!fields) return "Couldn't save. Read the message below and try again.";
  return `Couldn't save. Fix the highlighted ${fields === 1 ? 'field' : 'fields'} and try again.`;
}

/** Today as YYYY-MM-DD in the user's own time zone (the native date picker's max). */
function localToday(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export interface PatientFormDialogProps {
  mode: FormMode;
  defaultValues: PatientFormValues;
  /** Field errors from a rejected save (400/409), shown when the dialog reopens. */
  serverErrors?: ApiFieldError[];
  onSubmit: (input: PatientInput) => void;
  onClose: () => void;
  /** Where focus goes when the dialog closes (the row's actions button or the Add button). */
  returnFocus?: () => HTMLElement | null;
}

export function PatientFormDialog({
  mode,
  defaultValues,
  serverErrors,
  onSubmit,
  onClose,
  returnFocus,
}: PatientFormDialogProps) {
  const form = useForm<PatientFormValues, unknown, PatientInput>({
    resolver: zodResolver(PatientFormSchema),
    defaultValues,
    mode: 'onTouched',
  });
  const formId = useId();

  useEffect(() => {
    for (const error of serverErrors ?? []) {
      const name = FIELD_NAMES.has(error.field) ? (error.field as FieldSpec['name']) : 'root';
      form.setError(name, { type: SERVER_ERROR, message: error.message });
    }
  }, [serverErrors, form]);
  // setError can't focus yet (the inputs mount with the portal), so the dialog opens on the first
  // field the server rejected.
  const firstServerField = serverErrors?.find((e) => FIELD_NAMES.has(e.field))?.field;

  const { errors, dirtyFields, isSubmitted, isSubmitting } = form.formState;
  const copy = COPY[mode];

  return (
    // A stray click on the backdrop must not throw away what was typed: only Escape, the X and
    // Cancel close the form.
    <Dialog open disablePointerDismissal onOpenChange={(open) => !open && onClose()}>
      {/* Taller than a phone screen: only the fields scroll, the title and the buttons stay. */}
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-lg"
        initialFocus={
          firstServerField
            ? () => document.getElementById(`${formId}-${firstServerField}`)
            : undefined
        }
        finalFocus={returnFocus ? () => returnFocus() : undefined}
      >
        <DialogHeader className="max-md:pr-10">
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{describe(serverErrors)}</DialogDescription>
        </DialogHeader>
        <form
          id={formId}
          noValidate
          onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
          className="-mx-4 min-h-0 overflow-y-auto px-4 py-1"
        >
          <FieldGroup className="grid gap-4 md:grid-cols-2">
            {FIELDS.map((spec) => {
              // A field shows its error once it was edited or the form submitted, or when the
              // server rejected it: tabbing past a field or pressing Cancel never flags it.
              const fieldError = errors[spec.name];
              const error =
                fieldError &&
                (fieldError.type === SERVER_ERROR || isSubmitted || dirtyFields[spec.name])
                  ? fieldError
                  : undefined;
              const inputId = `${formId}-${spec.name}`;
              const errorId = `${inputId}-error`;
              const hintId = `${inputId}-hint`;
              const describedBy =
                [spec.hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;
              return (
                <Field key={spec.name} data-invalid={error ? true : undefined}>
                  <FieldLabel htmlFor={inputId}>{spec.label}</FieldLabel>
                  <Input
                    id={inputId}
                    type={spec.type}
                    inputMode={spec.inputMode}
                    // The patient is someone else: personal autofill would offer the staff
                    // member's own name, email, phone and birthday.
                    autoComplete="off"
                    aria-required
                    aria-invalid={error ? true : undefined}
                    aria-describedby={describedBy}
                    placeholder={spec.placeholder}
                    min={spec.type === 'date' ? DOB_MIN : undefined}
                    max={spec.type === 'date' ? localToday() : undefined}
                    className="h-11 text-base md:h-9 md:text-sm"
                    {...form.register(spec.name, {
                      // The server judged the old value (e.g. email taken): editing clears it.
                      onChange: () => {
                        if (form.getFieldState(spec.name).error?.type === SERVER_ERROR) {
                          form.clearErrors(spec.name);
                        }
                      },
                    })}
                  />
                  {spec.hint && <FieldDescription id={hintId}>{spec.hint}</FieldDescription>}
                  {error && <FieldError id={errorId}>{error.message}</FieldError>}
                </Field>
              );
            })}
          </FieldGroup>
          {errors.root && (
            <p role="alert" className="mt-4 text-sm text-destructive">
              {errors.root.message}
            </p>
          )}
        </form>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" className="h-11 md:h-9" />}>
            Cancel
          </DialogClose>
          <Button type="submit" form={formId} disabled={isSubmitting} className="h-11 md:h-9">
            {copy.submit}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
