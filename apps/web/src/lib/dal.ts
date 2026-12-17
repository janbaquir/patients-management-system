import 'server-only';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { LoginReason, loginUrl, PATHNAME_HEADER } from '@/lib/routes';
import { readSession, type Session, SessionProblem } from '@/lib/session';

/** The current session, read once per request. */
export const getSession = cache(readSession);

/** For protected pages: the session, or a redirect to /login that comes back here. */
export async function requireSession(): Promise<Session> {
  const result = await getSession();
  if ('session' in result) return result.session;
  const next = (await headers()).get(PATHNAME_HEADER) ?? undefined;
  redirect(
    loginUrl(next, result.problem === SessionProblem.Expired ? LoginReason.Expired : undefined),
  );
}
