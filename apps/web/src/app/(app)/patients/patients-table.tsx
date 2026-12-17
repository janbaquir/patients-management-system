'use client';

import { LIST_LIMITS, type Patient, SortField, SortOrder } from '@pms/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useQueryStates } from 'nuqs';
import { useEffect, useMemo } from 'react';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableSkeleton } from '@/components/data-table/data-table-skeleton';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Breakpoint, useMediaQuery } from '@/hooks/use-media-query';
import { useDataTable } from '@/hooks/use-data-table';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { ApiError } from '@/lib/api-client';
import { createDataTableConfig } from '@/lib/data-table-config';
import { useRememberListSearch } from '@/lib/list-url';
import { type ListParams, listPatients, patientKeys } from '@/lib/patients-api';
import { PatientColumn, type RowActions, patientColumns } from './columns';

const SEARCH_DEBOUNCE_MS = 300;
const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;
/** While the total is unknown, tanstack treats -1 as "more pages may exist". */
const UNKNOWN_PAGE_COUNT = -1;
const EMPTY_ROWS: Patient[] = [];
const SKELETON_COLUMNS = 6;
/** Below md, every control in the table (tablecn's own included) is at least 44 px. */
const TOUCH_TARGETS =
  'max-md:[&_button]:min-h-11 max-md:[&_button]:min-w-11 max-md:[&_input]:h-11 max-md:[&_input]:text-base';

export const patientsTableConfig = createDataTableConfig({
  columns: { [PatientColumn.Patient]: {}, [PatientColumn.Dob]: {} },
  defaultSorting: [{ id: PatientColumn.Patient, desc: false }],
  defaultPageSize: LIST_LIMITS.defaultLimit,
  pageSizeOptions: PAGE_SIZE_OPTIONS,
});

const SORT_FIELDS = new Set<string>(Object.values(SortField));
const isSortField = (id: string): id is SortField => SORT_FIELDS.has(id);

/** The URL state, as the API's list params. Search is debounced so typing doesn't fire a request per key. */
function useListParams(): ListParams {
  const [{ page, perPage, sort, search }] = useQueryStates(patientsTableConfig.stateParsers, {
    urlKeys: patientsTableConfig.urlKeys,
  });
  useRememberListSearch();
  const debouncedSearch = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS);
  const first = sort[0];
  return {
    page,
    limit: perPage,
    sortBy: first && isSortField(first.id) ? first.id : SortField.LastName,
    sortOrder: first?.desc ? SortOrder.Desc : SortOrder.Asc,
    search: debouncedSearch.slice(0, LIST_LIMITS.searchMaxLength) || undefined,
  };
}

/** Columns hide by priority on small screens: email from md, phone from lg, updated from xl. */
function useResponsiveColumns(setVisibility: (v: Record<string, boolean>) => void) {
  const md = useMediaQuery(Breakpoint.Md);
  const lg = useMediaQuery(Breakpoint.Lg);
  const xl = useMediaQuery(Breakpoint.Xl);
  useEffect(() => {
    setVisibility({
      [PatientColumn.Email]: md,
      [PatientColumn.Phone]: lg,
      [PatientColumn.Updated]: xl,
    });
  }, [md, lg, xl, setVisibility]);
}

export interface PatientsTableProps extends RowActions {
  onAdd?: () => void;
}

/** Edit and Delete appear only when the caller passes them (it checks the role). */
export function PatientsTable({ onEdit, onDelete, onAdd }: PatientsTableProps) {
  const params = useListParams();
  const query = useQuery({
    queryKey: patientKeys.list(params),
    queryFn: ({ signal }) => listPatients(params, signal),
    placeholderData: keepPreviousData,
  });
  const total = query.data?.total;
  const rows = query.data?.data ?? EMPTY_ROWS;

  const columns = useMemo(() => patientColumns({ onEdit, onDelete }), [onEdit, onDelete]);

  const { table } = useDataTable({
    config: patientsTableConfig,
    data: rows,
    columns,
    pageCount: total === undefined ? UNKNOWN_PAGE_COUNT : Math.ceil(total / params.limit),
    rowCount: total,
    getRowId: (row) => row.id,
    enableMultiSort: false,
    initialState: {
      columnPinning: { start: [PatientColumn.Patient], end: [PatientColumn.Actions] },
    },
  });
  useResponsiveColumns(table.setColumnVisibility);

  const toolbar = <DataTableToolbar table={table} globalFilterPlaceholder="Search patients" />;

  if (query.isPending) {
    return (
      <DataTableSkeleton
        columnCount={SKELETON_COLUMNS}
        rowCount={params.limit}
        withViewOptions={false}
      />
    );
  }

  if (query.isError && !query.data) {
    const error = query.error;
    return (
      <div className={`flex flex-col gap-2.5 ${TOUCH_TARGETS}`}>
        {toolbar}
        <Alert variant="destructive">
          <AlertTitle>Could not load patients</AlertTitle>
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

  const refetching = query.isPlaceholderData && query.isFetching;
  const first = total ? (params.page - 1) * params.limit + 1 : 0;
  const last = total ? Math.min(params.page * params.limit, total) : 0;
  const rangeText = total
    ? `Showing ${first}-${last} of ${total} patients`
    : params.search
      ? 'No matching patients'
      : 'No patients';

  return (
    <div className={`relative ${TOUCH_TARGETS}`} aria-busy={refetching}>
      {refetching && (
        <div className="absolute inset-x-0 -top-1 h-0.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full w-1/3 animate-pulse bg-primary motion-reduce:animate-none" />
        </div>
      )}
      <DataTable
        table={table}
        aria-label="Patients"
        statusText={rangeText}
        className={refetching ? 'opacity-60 transition-opacity' : undefined}
        emptyState={
          <EmptyState
            search={params.search}
            onClear={() => table.setGlobalFilter('')}
            onAdd={onAdd}
          />
        }
      >
        {toolbar}
      </DataTable>
    </div>
  );
}

function EmptyState({
  search,
  onClear,
  onAdd,
}: {
  search?: string;
  onClear: () => void;
  onAdd?: () => void;
}) {
  if (search) {
    return (
      <div className="flex flex-col items-center gap-3 py-6">
        <p>No patients match &ldquo;{search}&rdquo;.</p>
        <Button variant="outline" onClick={onClear}>
          Clear search
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-3 py-6">
      <p>No patients yet.</p>
      {onAdd && <Button onClick={onAdd}>Add patient</Button>}
    </div>
  );
}
