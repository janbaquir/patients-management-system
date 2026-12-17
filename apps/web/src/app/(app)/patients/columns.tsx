'use client';

import { type Patient, SortField } from '@pms/contracts';
import type { ColumnDef } from '@tanstack/react-table';
import { Eye, Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { getDataTableActionsColumn } from '@/components/data-table/data-table-actions-column';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import type { DataTableFeatures } from '@/lib/data-table-features';
import {
  ageInYears,
  formatDob,
  formatPhone,
  formatTimestamp,
  fullName,
} from '@/lib/patient-format';
import { patientRoute } from '@/lib/routes';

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
      cell: ({ row }) => (
        <Link
          href={patientRoute(row.original.id)}
          className="inline-flex min-h-11 items-center font-medium underline-offset-4 hover:underline md:min-h-0"
        >
          {row.original.lastName}, {row.original.firstName}
        </Link>
      ),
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
      header: ({ column }) => <DataTableColumnHeader column={column} label="Email" />,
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
  ];
}
