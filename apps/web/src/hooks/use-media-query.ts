import { useSyncExternalStore } from 'react';

/** Tailwind's default breakpoints, as media queries. */
export enum Breakpoint {
  Md = '(min-width: 48rem)',
  Lg = '(min-width: 64rem)',
  Xl = '(min-width: 80rem)',
}

/** false on the server and the first client render, so markup matches; updates after hydration. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
