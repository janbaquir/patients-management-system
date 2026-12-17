'use client';

import { type Patient, SortField } from '@pms/contracts';
import type { ColumnDef } from '@tanstack/react-table';
import { Ellipsis, Eye, Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { getDataTableActionsColumn } from '@/components/data-table/data-table-actions-column';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import type { DataTableFeatures } from '@/lib/data-table-features';
import { formatAge, formatDob, formatPhone, formatTimestamp, fullName } from '@/lib/patient-format';
import { isTempId, useIsSaving } from '@/lib/patient-mutations';
import { patientRoute } from '@/lib/routes';

export enum PatientColumn {
  Patient = SortField.LastName,
  Dob = SortField.Dob,
  Email = 'email',
  Phone = 'phoneNumber',
  Updated = 'updatedAt',
  Actions = 'actions',
}

/** Column widths in px from md up (the rest use tanstack's 150); extra space is shared out. */
enum ColumnWidth {
  /** The date and the age in years on one line. */
  Dob = 170,
  /** Wide enough for most addresses; longer ones end in an ellipsis, full value in a tooltip. */
  Email = 260,
}

/**
 * Below md only Patient, Date of birth and Actions show. These widths fit them on a 360 px phone
 * without sideways scrolling (130 + 130 + 60 = 320 px); the age then goes under the date, and the
 * Actions cell holds the 44 px trigger plus 8 px of padding on each side.
 */
export const PHONE_COLUMN_WIDTHS: Record<string, number> = {
  [PatientColumn.Patient]: 130,
  [PatientColumn.Dob]: 130,
  [PatientColumn.Actions]: 60,
};

export interface RowActions {
  /** Present only when the user may edit (the role gate lives in the caller). */
  onEdit?: (patient: Patient) => void;
  onDelete?: (patient: Patient) => void;
}

type Column = ColumnDef<DataTableFeatures, Patient>;

export function patientColumns({ onEdit, onDelete }: RowActions): Column[] {
  return [
    {
      id: PatientColumn.Patient,
      accessorFn: (p) => `${p.lastName}, ${p.firstName}`,
      meta: { label: 'Patient' },
      header: ({ column }) => <DataTableColumnHeader column={column} label="Patient" />,
      cell: ({ row }) => <PatientCell patient={row.original} />,
      enableHiding: false,
    },
    {
      id: PatientColumn.Dob,
      accessorKey: 'dob',
      meta: { label: 'Date of birth' },
      size: ColumnWidth.Dob,
      header: ({ column }) => <DataTableColumnHeader column={column} label="Date of birth" />,
      // One line when the column has room for it, else the age goes under the date (phones).
      cell: ({ row }) => (
        <div className="@container">
          <span className="flex flex-col tabular-nums @min-[11rem]:block">
            <span>{formatDob(row.original.dob)}</span>{' '}
            <span className="text-muted-foreground">({formatAge(row.original.dob)})</span>
          </span>
        </div>
      ),
    },
    {
      id: PatientColumn.Email,
      accessorKey: 'email',
      meta: { label: 'Email' },
      size: ColumnWidth.Email,
      // The API sorts by name and date of birth only: the other columns get a plain label, not a
      // sort menu (they still hide and show from the View menu).
      header: 'Email',
      // Long addresses end in an ellipsis instead of running into the phone column.
      cell: ({ row }) => (
        <span className="block truncate" title={row.original.email}>
          {row.original.email}
        </span>
      ),
    },
    {
      id: PatientColumn.Phone,
      accessorKey: 'phoneNumber',
      meta: { label: 'Phone' },
      header: 'Phone',
      cell: ({ row }) => (
        <span className="tabular-nums">{formatPhone(row.original.phoneNumber)}</span>
      ),
    },
    {
      id: PatientColumn.Updated,
      accessorKey: 'updatedAt',
      meta: { label: 'Updated' },
      header: 'Updated',
      cell: ({ row }) => (
        <span className="text-muted-foreground tabular-nums">
          {formatTimestamp(row.original.updatedAt)}
        </span>
      ),
    },
    withTempRowsDisabled(
      getDataTableActionsColumn<Patient>({
        getAriaLabel: (row) => `Actions for ${fullName(row.original)}`,
        actions: ({ row }) => (
          <>
            <DropdownMenuItem render={<Link href={patientRoute(row.original.id)} />}>
              <Eye aria-hidden />
              View details
            </DropdownMenuItem>
            {onEdit && (
              <DropdownMenuItem onClick={() => onEdit(row.original)}>
                <Pencil aria-hidden />
                Edit
              </DropdownMenuItem>
            )}
            {onDelete && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => onDelete(row.original)}>
                  <Trash2 aria-hidden />
                  Delete
                </DropdownMenuItem>
              </>
            )}
          </>
        ),
      }),
    ),
  ];
}

function PatientCell({ patient }: { patient: Patient }) {
  const saving = useIsSaving(patient.id);
  const name = `${patient.lastName}, ${patient.firstName}`;
  // Below md the link itself is the 44 px touch target. Long names end in an ellipsis and keep
  // the Saving badge in view.
  return (
    <span className="flex min-w-0 items-center gap-2">
      {isTempId(patient.id) ? (
        <span className="truncate font-medium" title={name}>
          {name}
        </span>
      ) : (
        <Link
          href={patientRoute(patient.id)}
          className="flex min-h-11 min-w-0 items-center font-medium underline-offset-4 hover:underline md:min-h-0 pointer-coarse:underline pointer-coarse:decoration-muted-foreground/50"
        >
          <span className="truncate" title={name}>
            {name}
          </span>
        </Link>
      )}
      {saving && <Badge variant="secondary">Saving…</Badge>}
    </span>
  );
}

/** A row that exists only in the cache (create in flight) has no id the API knows yet. */
function withTempRowsDisabled(column: Column): Column {
  const cell = column.cell;
  return {
    ...column,
    cell: (context) =>
      isTempId(context.row.original.id) ? (
        <Button variant="ghost" size="icon-sm" disabled aria-label="Saving, actions unavailable">
          <Ellipsis aria-hidden />
        </Button>
      ) : typeof cell === 'function' ? (
        cell(context)
      ) : null,
  };
}
