'use client';

import type { Patient } from '@pms/contracts';
import { Plus } from 'lucide-react';
import { useCallback, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { ROW_ACTIONS_SELECTOR, rowTrigger, usePatientEditor } from './patient-editor';
import { PatientsTable } from './patients-table';

export function PatientsView() {
  const editor = usePatientEditor();
  const addButton = useRef<HTMLButtonElement>(null);
  const { openCreate, openEdit, requestDelete } = editor;

  const onAdd = useCallback(() => openCreate(() => addButton.current), [openCreate]);
  const onEdit = useCallback(
    (patient: Patient) => openEdit(patient, () => rowTrigger(patient.id)),
    [openEdit],
  );
  // Cancel returns to the row's menu. After a delete the row is gone: focus the next row's
  // actions, else the previous, else Add.
  const onDelete = useCallback(
    (patient: Patient) =>
      requestDelete({
        patient,
        returnFocus: () => rowTrigger(patient.id),
        focusAfterDelete: () => {
          const triggers = [...document.querySelectorAll<HTMLElement>(ROW_ACTIONS_SELECTOR)];
          const index = triggers.findIndex((el) => el.dataset['rowActions'] === patient.id);
          return triggers[index + 1] ?? triggers[index - 1] ?? addButton.current;
        },
      }),
    [requestDelete],
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Patients</h1>
        {editor.canCreate && (
          <Button ref={addButton} onClick={onAdd} className="h-11 md:h-9">
            <Plus aria-hidden />
            Add patient
          </Button>
        )}
      </div>
      <PatientsTable
        onEdit={editor.canUpdate ? onEdit : undefined}
        onDelete={editor.canDelete ? onDelete : undefined}
        onAdd={editor.canCreate ? onAdd : undefined}
      />
    </>
  );
}
