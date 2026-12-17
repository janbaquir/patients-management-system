import { useEffect, useSyncExternalStore } from 'react';
import { AppRoute } from '@/lib/routes';

/** The list's last query string (page, sort, search), so "Back to patients" returns to it. */
const STORAGE_KEY = 'pms.patients.search';

export function useRememberListSearch(): void {
  const search = typeof window === 'undefined' ? '' : window.location.search;
  useEffect(() => {
    sessionStorage.setItem(STORAGE_KEY, search);
  });
}

const noSubscription = () => () => {};

/** The list URL to go back to: the remembered state on the client, the bare list on the server. */
export function useListHref(): string {
  return useSyncExternalStore(
    noSubscription,
    () => `${AppRoute.Patients}${sessionStorage.getItem(STORAGE_KEY) ?? ''}`,
    () => AppRoute.Patients,
  );
}
