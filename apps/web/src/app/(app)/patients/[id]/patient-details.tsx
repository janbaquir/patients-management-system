'use client';

import { type ListPatientsResponse, type Patient, PatientId } from '@pms/contracts';
import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef } from 'react';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api-client';
import { HttpStatus } from '@/lib/http-status';
import { useListHref } from '@/lib/list-url';
import { formatAge, formatDob, formatPhone, formatTimestamp, fullName } from '@/lib/patient-format';
import { getPatient, patientKeys } from '@/lib/patients-api';
import { usePatientEditor } from '../patient-editor';

const DETAIL_ROWS = 5;

/** The row the list already has, so a click from the list renders instantly. */
function fromCachedLists(qc: QueryClient, id: string) {
  for (const [key, list] of qc.getQueriesData<ListPatientsResponse>({
    queryKey: patientKeys.lists(),
  })) {
    const patient = list?.data.find((p) => p.id === id);
    if (patient) return { patient, updatedAt: qc.getQueryState(key)?.dataUpdatedAt };
  }
  return undefined;
}

const isNotFound = (error: unknown) =>
  error instanceof ApiError && error.status === (HttpStatus.NotFound as number);

export function PatientDetails({ id }: { id: string }) {
  const qc = useQueryClient();
  const listHref = useListHref();
  const validId = PatientId.safeParse(id).success;
  const query = useQuery({
    queryKey: patientKeys.detail(id),
    queryFn: ({ signal }) => getPatient(id, signal),
    enabled: validId,
    initialData: () => fromCachedLists(qc, id)?.patient,
    initialDataUpdatedAt: () => fromCachedLists(qc, id)?.updatedAt,
  });

  const back = (
    <Link
      href={listHref}
      className="inline-flex min-h-11 items-center gap-1 self-start text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline md:min-h-0"
    >
      <ArrowLeft aria-hidden className="size-4" />
      Back to patients
    </Link>
  );

  if (!validId || isNotFound(query.error)) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <h1 className="text-2xl font-semibold tracking-tight">Patient not found</h1>
        <p className="text-muted-foreground">This patient doesn&apos;t exist or was deleted.</p>
      </div>
    );
  }

  if (query.isError && !query.data) {
    const error = query.error;
    return (
      <div className="flex flex-col gap-4">
        {back}
        <h1 className="text-2xl font-semibold tracking-tight">Patient</h1>
        <Alert variant="destructive">
          <AlertTitle>Could not load the patient</AlertTitle>
          <AlertDescription>
            {error.message}
            {error instanceof ApiError && error.reference && (
              <>
                {' '}
                Reference: <code className="font-mono">{error.reference}</code>
              </>
            )}
          </AlertDescription>
          <AlertAction>
            <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
              Try again
            </Button>
          </AlertAction>
        </Alert>
      </div>
    );
  }

  if (!query.data) {
    return (
      <div role="status" aria-label="Loading patient" className="flex flex-col gap-4">
        {back}
        <h1 className="sr-only">Loading patient</h1>
        <Skeleton className="h-8 w-64" />
        <Card>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {Array.from({ length: DETAIL_ROWS }, (_, i) => (
              <Skeleton key={i} className="h-10" />
            ))}
          </CardContent>
        </Card>
      </div>
    );
  }

  return <PatientCard patient={query.data} back={back} listHref={listHref} />;
}

function PatientCard({
  patient,
  back,
  listHref,
}: {
  patient: Patient;
  back: React.ReactNode;
  listHref: string;
}) {
  const router = useRouter();
  const editor = usePatientEditor();
  const editButton = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);

  const details: [string, React.ReactNode][] = [
    [
      'Date of birth',
      <span key="dob" className="tabular-nums">
        {formatDob(patient.dob)}{' '}
        <span className="text-muted-foreground">({formatAge(patient.dob)})</span>
      </span>,
    ],
    [
      'Email',
      <a
        key="email"
        href={`mailto:${patient.email}`}
        className="inline-flex min-h-11 items-center break-all underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-current md:min-h-0"
      >
        {patient.email}
      </a>,
    ],
    [
      'Phone',
      <a
        key="phone"
        href={`tel:${patient.phoneNumber}`}
        className="inline-flex min-h-11 items-center tabular-nums underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-current md:min-h-0"
      >
        {formatPhone(patient.phoneNumber)}
      </a>,
    ],
    [
      'Created',
      <span key="created" className="tabular-nums">
        {formatTimestamp(patient.createdAt)}
      </span>,
    ],
    [
      'Last updated',
      <span key="updated" className="tabular-nums">
        {formatTimestamp(patient.updatedAt)}
      </span>,
    ],
  ];

  return (
    <div className="flex flex-col gap-4">
      {back}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{fullName(patient)}</h1>
        <div className="flex gap-2">
          {editor.canUpdate && (
            <Button
              ref={editButton}
              variant="outline"
              className="h-11 md:h-9"
              onClick={() => editor.openEdit(patient, () => editButton.current)}
            >
              <Pencil aria-hidden />
              Edit
            </Button>
          )}
          {editor.canDelete && (
            <Button
              ref={deleteButton}
              variant="destructive"
              className="h-11 md:h-9"
              onClick={() =>
                editor.requestDelete({
                  patient,
                  returnFocus: () => deleteButton.current,
                  // Optimistic: the list already lacks the row; a failure restores it with a toast.
                  onConfirmed: () => router.push(listHref),
                })
              }
            >
              <Trash2 aria-hidden />
              Delete
            </Button>
          )}
        </div>
      </div>
      <Card>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            {details.map(([term, value]) => (
              <div key={term} className="flex flex-col gap-1">
                <dt className="text-xs font-medium text-muted-foreground">{term}</dt>
                <dd className="text-sm">{value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
