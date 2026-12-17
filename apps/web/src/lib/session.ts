import 'server-only';
import { Role } from '@pms/contracts';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { env } from '@/lib/env';

/** `__Host-` pins the cookie to this host over HTTPS; plain local http can't use the prefix. */
enum SessionCookie {
  Secure = '__Host-pms_session',
  Local = 'pms_session',
}

export const sessionCookieName = () =>
  env().COOKIE_SECURE ? SessionCookie.Secure : SessionCookie.Local;

const MS_PER_SECOND = 1000;

/**
 * The JWT payload, decoded only to show who is signed in and when the session ends. The web
 * server never trusts it for access: the API verifies the signature on every call.
 */
const SessionPayload = z.object({
  sub: z.string(),
  email: z.string(),
  role: z.enum(Role),
  exp: z.number().int(),
});

export interface Session {
  token: string;
  userId: string;
  email: string;
  role: Role;
  /** Expiry in epoch milliseconds. */
  expiresAt: number;
}

export enum SessionProblem {
  Missing = 'missing',
  Invalid = 'invalid',
  Expired = 'expired',
}

export type SessionResult = { session: Session } | { problem: SessionProblem };

const JWT_PARTS = 3;

/** Decodes (does not verify) a JWT's payload: base64url → JSON → zod. */
export function decodeSession(token: string, now = Date.now()): SessionResult {
  const parts = token.split('.');
  if (parts.length !== JWT_PARTS || !parts[1]) return { problem: SessionProblem.Invalid };
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return { problem: SessionProblem.Invalid };
  }
  const payload = SessionPayload.safeParse(json);
  if (!payload.success) return { problem: SessionProblem.Invalid };
  const expiresAt = payload.data.exp * MS_PER_SECOND;
  if (expiresAt <= now) return { problem: SessionProblem.Expired };
  const { sub: userId, email, role } = payload.data;
  return { session: { token, userId, email, role, expiresAt } };
}

/** Time left on the token by the server's clock (the client's may be wrong). */
export const msUntilExpiry = (session: Session, now = Date.now()) => session.expiresAt - now;

export async function readSession(): Promise<SessionResult> {
  const token = (await cookies()).get(sessionCookieName())?.value;
  return token ? decodeSession(token) : { problem: SessionProblem.Missing };
}

/** Stores the API's JWT as-is, living exactly as long as the token. */
export async function setSessionCookie(session: Session): Promise<void> {
  (await cookies()).set(sessionCookieName(), session.token, {
    httpOnly: true,
    secure: env().COOKIE_SECURE,
    sameSite: 'lax',
    path: '/',
    maxAge: Math.max(0, Math.floor((session.expiresAt - Date.now()) / MS_PER_SECOND)),
  });
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete({ name: sessionCookieName(), path: '/', secure: env().COOKIE_SECURE });
}
