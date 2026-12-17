'use client';

import { LIST_LIMITS, type Patient, SortField, SortOrder, searchTerms } from '@pms/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useQueryStates } from 'nuqs';
import { useEffect, useMemo, useState } from 'react';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableSkeleton } from '@/components/data-table/data-table-skeleton';
import { DataTableToolbar } from '@/components/data-table/data-table-toolbar';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Breakpoint, useMediaQuery } from '@/hooks/use-media-query';
import { useDataTable } from '@/hooks/use-data-table';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { ApiError } from '@/lib/api-client';
import { HttpStatus } from '@/lib/http-status';
import { createDataTableConfig } from '@/lib/data-table-config';
import { useRememberListSearch } from '@/lib/list-url';
import { formatCount, formatNumber } from '@/lib/patient-format';
import { type ListParams, listPatients, patientKeys } from '@/lib/patients-api';
import { PHONE_COLUMN_WIDTHS, PatientColumn, type RowActions, patientColumns } from './columns';

const SEARCH_DEBOUNCE_MS = 300;
const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;
/** While the total is unknown, tanstack treats -1 as "more pages may exist". */
const UNKNOWN_PAGE_COUNT = -1;
const EMPTY_ROWS: Patient[] = [];
/** Below md, loading rows are as tall as real ones (the 44 px name link plus the cell padding). */
const SKELETON_TOUCH_ROWS = 'max-md:[&_td]:h-15 max-md:[&_th]:h-11';
const SEARCH_INPUT_SELECTOR = '[data-slot=data-table-toolbar] input';
const focusSearch = () => document.querySelector<HTMLInputElement>(SEARCH_INPUT_SELECTOR)?.focus();
const refocusSearchIfLost = () => {
  if (!document.activeElement || document.activeElement === document.body) focusSearch();
};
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

/** The API accepts at most searchMaxTerms words and searchMaxLength characters. */
const toApiSearch = (search: string) =>
  searchTerms(search)
    .slice(0, LIST_LIMITS.searchMaxTerms)
    .join(' ')
    .slice(0, LIST_LIMITS.searchMaxLength) || undefined;

/**
 * "Showing 11–20 of 134 patients". Only a list of exactly one says "Showing 1 of 1 patient": a
 * one-row last page keeps its range ("121–121 of 121"), so it can't read as the whole list.
 */
function describeRange({ page, limit }: ListParams, total: number): string {
  const first = (page - 1) * limit + 1;
  const last = Math.min(page * limit, total);
  if (first > total) return formatCount(total, 'patient'); // a page past the end, until it's corrected
  const range = total === 1 ? formatNumber(first) : `${formatNumber(first)}–${formatNumber(last)}`;
  return `Showing ${range} of ${formatCount(total, 'patient')}`;
}

const sameParams = (a: ListParams, b: ListParams) =>
  (Object.keys(a) as (keyof ListParams)[]).every((key) => a[key] === b[key]);

/**
 * The URL state, as the API's list params. Search is debounced so typing doesn't fire a request
 * per key; clearing it applies at once. While a search is still being typed, the previous params
 * stay in force, so the page reset that typing causes doesn't fetch page 1 of the old search.
 */
function useListParams(): ListParams {
  const [{ page, perPage, sort, search }] = useQueryStates(patientsTableConfig.stateParsers, {
    urlKeys: patientsTableConfig.urlKeys,
  });
  useRememberListSearch();
  const typed = search.trim();
  const debouncedSearch = useDebouncedValue(typed, SEARCH_DEBOUNCE_MS);
  const typing = typed !== '' && typed !== debouncedSearch;
  const first = sort[0];
  const params: ListParams = {
    page,
    limit: perPage,
    sortBy: first && isSortField(first.id) ? first.id : SortField.LastName,
    sortOrder: first?.desc ? SortOrder.Desc : SortOrder.Asc,
    search: toApiSearch(typing ? debouncedSearch : typed),
  };
  // Adjusting state during render (React's documented pattern) keeps the last settled params.
  const [settled, setSettled] = useState(params);
  if (!typing && !sameParams(settled, params)) setSettled(params);
  return typing ? settled : params;
}

/** The loading skeleton hides the same columns as useResponsiveColumns, at the same breakpoints. */
const SKELETON_HIDDEN_BELOW: Partial<Record<string, string>> = {
  [PatientColumn.Email]: 'hidden md:table-cell',
  [PatientColumn.Phone]: 'hidden lg:table-cell',
  [PatientColumn.Updated]: 'hidden xl:table-cell',
};

/** From md up every column uses the size its definition gives. */
const DEFAULT_COLUMN_WIDTHS: Record<string, number> = {};

/**
 * Columns hide by priority on small screens: email from md, phone from lg, updated from xl. Below
 * md the columns left get phone widths, so the table fits the screen.
 */
function useResponsiveColumns(
  setVisibility: (visibility: Record<string, boolean>) => void,
  setSizing: (sizing: Record<string, number>) => void,
) {
  const md = useMediaQuery(Breakpoint.Md);
  const lg = useMediaQuery(Breakpoint.Lg);
  const xl = useMediaQuery(Breakpoint.Xl);
  useEffect(() => {
    setVisibility({
      [PatientColumn.Email]: md,
      [PatientColumn.Phone]: lg,
      [PatientColumn.Updated]: xl,
    });
    setSizing(md ? DEFAULT_COLUMN_WIDTHS : PHONE_COLUMN_WIDTHS);
  }, [md, lg, xl, setVisibility, setSizing]);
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
    // The API always sorts: picking the checked Asc/Desc again keeps it instead of clearing it.
    enableSortingRemoval: false,
    initialState: {
      columnPinning: { start: [PatientColumn.Patient], end: [PatientColumn.Actions] },
    },
  });
  useResponsiveColumns(table.setColumnVisibility, table.setColumnSizing);

  const toolbar = (
    <DataTableToolbar table={table} globalFilterPlaceholder="Search name, email, phone" />
  );

  const refetching = query.isPlaceholderData && query.isFetching;
  const rangeText = total
    ? describeRange(params, total)
    : params.search
      ? 'No matching patients'
      : 'No patients';

  // The toolbar keeps one place in the tree in every state, so the search input never remounts
  // (and loses focus) when the list switches between results and an error.
  return (
    <div className={`relative flex flex-col gap-2.5 ${TOUCH_TARGETS}`} aria-busy={refetching}>
      {refetching && (
        <div className="absolute inset-x-0 -top-1 h-0.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full w-1/3 animate-pulse bg-primary motion-reduce:animate-none" />
        </div>
      )}
      {toolbar}
      {query.isPending ? (
        <DataTableSkeleton
          columnCount={columns.length}
          cellClassNames={columns.map((column) => SKELETON_HIDDEN_BELOW[column.id ?? ''] ?? '')}
          rowCount={params.limit}
          withViewOptions={false}
          className={SKELETON_TOUCH_ROWS}
        />
      ) : query.isError && !query.data ? (
        <ListError
          error={query.error}
          onRetry={() =>
            void query.refetch().then((result) => {
              // Back to the search box only if the retry worked and focus fell to the page.
              if (result.isSuccess) requestAnimationFrame(refocusSearchIfLost);
            })
          }
        />
      ) : (
        <DataTable
          table={table}
          aria-label="Patients"
          statusText={rangeText}
          className={refetching ? 'opacity-60 transition-opacity' : undefined}
          emptyState={
            // Placeholder rows belong to the previous params, so their "no results" isn't ours.
            query.isPlaceholderData || (total && query.isFetching) ? (
              <p className="py-6">Loading patients…</p>
            ) : total ? (
              // Rows are empty but patients exist: a page past the end.
              <PageOutOfRange onFirstPage={() => table.setPageIndex(0)} />
            ) : (
              <EmptyState
                search={params.search}
                onClear={() => {
                  table.setGlobalFilter('');
                  focusSearch();
                }}
                onAdd={onAdd}
              />
            )
          }
        />
      )}
    </div>
  );
}

/** A 400 won't succeed on retry, so it shows the field messages and no Try again button. */
function ListError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const api = error instanceof ApiError ? error : undefined;
  const invalid = api?.status === (HttpStatus.BadRequest as number);
  const details = invalid ? api?.fieldErrors.map((e) => e.message).join(' ') : undefined;
  return (
    <Alert variant="destructive">
      <AlertTitle>Could not load patients</AlertTitle>
      <AlertDescription>
        {details || error.message}
        {api?.reference && (
          <>
            {' '}
            Reference: <code className="font-mono">{api.reference}</code>
          </>
        )}
      </AlertDescription>
      {!invalid && (
        <AlertAction>
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        </AlertAction>
      )}
    </Alert>
  );
}

function PageOutOfRange({ onFirstPage }: { onFirstPage: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 py-6">
      <p>This page is empty.</p>
      <Button variant="outline" onClick={onFirstPage}>
        Go to the first page
      </Button>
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
