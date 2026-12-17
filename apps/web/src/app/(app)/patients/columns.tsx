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
import {
  ageInYears,
  formatDob,
  formatPhone,
  formatTimestamp,
  fullName,
} from '@/lib/patient-format';
import { isTempId, useIsSaving } from '@/lib/patient-mutations';
import { patientRoute } from '@/lib/routes';

/** Wide enough for most addresses; longer ones are truncated with the full value in a tooltip. */
const EMAIL_COLUMN_WIDTH = 260;

export enum PatientColumn {
  Patient = SortField.LastName,
  Dob = SortField.Dob,
  Email = 'email',
  Phone = 'phoneNumber',
  Updated = 'updatedAt',
  Actions = 'actions',
}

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
      header: ({ column }) => <DataTableColumnHeader column={column} label="Date of birth" />,
      cell: ({ row }) => (
        <span className="tabular-nums">
          {formatDob(row.original.dob)}{' '}
          <span className="text-muted-foreground">({ageInYears(row.original.dob)})</span>
        </span>
      ),
    },
    {
      id: PatientColumn.Email,
      accessorKey: 'email',
      meta: { label: 'Email' },
      size: EMAIL_COLUMN_WIDTH,
      header: ({ column }) => <DataTableColumnHeader column={column} label="Email" />,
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
      header: ({ column }) => <DataTableColumnHeader column={column} label="Phone" />,
      cell: ({ row }) => (
        <span className="tabular-nums">{formatPhone(row.original.phoneNumber)}</span>
      ),
    },
    {
      id: PatientColumn.Updated,
      accessorKey: 'updatedAt',
      meta: { label: 'Updated' },
      header: ({ column }) => <DataTableColumnHeader column={column} label="Updated" />,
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
  return (
    <span className="inline-flex min-h-11 items-center gap-2 md:min-h-0">
      {isTempId(patient.id) ? (
        <span className="font-medium">{name}</span>
      ) : (
        <Link
          href={patientRoute(patient.id)}
          className="font-medium underline-offset-4 hover:underline"
        >
          {name}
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
