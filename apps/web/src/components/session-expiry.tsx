'use client';

import { useEffect } from 'react';
import { redirectToLogin } from '@/lib/query-client';
import { LoginReason } from '@/lib/routes';

/** setTimeout's ceiling (about 24.8 days); longer sessions just re-arm on the next page load. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/** One timer that sends the user to login the moment the token expires. */
export function SessionExpiry({ expiresAt }: { expiresAt: number }) {
  useEffect(() => {
    const delay = Math.min(Math.max(0, expiresAt - Date.now()), MAX_TIMEOUT_MS);
    const timer = window.setTimeout(() => redirectToLogin(LoginReason.Expired), delay);
    return () => window.clearTimeout(timer);
  }, [expiresAt]);
  return null;
}
