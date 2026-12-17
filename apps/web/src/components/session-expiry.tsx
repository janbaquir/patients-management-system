'use client';

import { useEffect } from 'react';
import { redirectToLogin } from '@/lib/query-client';
import { LoginReason } from '@/lib/routes';

/** setTimeout's ceiling (about 24.8 days); longer sessions just re-arm on the next page load. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/**
 * One timer that sends the user to login when the token expires. It gets the time left as the
 * server measured it, not the expiry instant, so a wrong client clock can't end the session early
 * (or loop back to login after every sign-in). The API still rejects an expired token either way.
 */
export function SessionExpiry({ remainingMs }: { remainingMs: number }) {
  useEffect(() => {
    const delay = Math.min(Math.max(0, remainingMs), MAX_TIMEOUT_MS);
    const timer = window.setTimeout(() => redirectToLogin(LoginReason.Expired), delay);
    return () => window.clearTimeout(timer);
  }, [remainingMs]);
  return null;
}
