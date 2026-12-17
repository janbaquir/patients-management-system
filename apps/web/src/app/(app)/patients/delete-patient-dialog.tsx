'use client';

import type { Patient } from '@pms/contracts';
import { useRef } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { fullName } from '@/lib/patient-format';

export interface DeletePatientDialogProps {
  patient: Patient;
  onConfirm: () => void;
  onClose: () => void;
  /** Cancel or Escape: back to the control that opened the dialog. */
  returnFocus?: () => HTMLElement | null;
  /** After Delete, when that control may be gone with the row. */
  focusAfterDelete?: () => HTMLElement | null;
}

export function DeletePatientDialog({
  patient,
  onConfirm,
  onClose,
  returnFocus,
  focusAfterDelete,
}: DeletePatientDialogProps) {
  const confirmed = useRef(false);
  // The safe choice gets focus, so Enter on open never deletes.
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent
        initialFocus={cancelRef}
        finalFocus={() => {
          const target = confirmed.current ? (focusAfterDelete ?? returnFocus) : returnFocus;
          return target?.() ?? true;
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {fullName(patient)}?</AlertDialogTitle>
          <AlertDialogDescription>
            This removes the patient record. It can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancelRef} className="h-11 md:h-9">
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className="h-11 md:h-9"
            onClick={() => {
              confirmed.current = true;
              onConfirm();
            }}
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
