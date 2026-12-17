import { AppRoute } from '@/lib/routes';

const PLACEHOLDER_ORIGIN = 'http://same-origin.invalid';
/** "//host" is protocol-relative: a browser treats it as another site. */
const PROTOCOL_RELATIVE = /^\/\//;
const TRAILING_SLASHES = /\/+$/;

/**
 * Only same-origin paths may be a post-login destination: "/patients?page=2" yes; "//evil.com",
 * "/\evil.com", "/.//evil.com", "https://evil.com" and the login page itself fall back to the list.
 * The check runs on the normalized URL, because dot segments and backslashes can turn a harmless
 * looking path into "//evil.com" after normalization.
 */
export function safeNext(next: unknown): string {
  if (typeof next !== 'string' || !next.startsWith('/')) return AppRoute.Patients;
  let url: URL;
  try {
    url = new URL(next, PLACEHOLDER_ORIGIN);
  } catch {
    return AppRoute.Patients;
  }
  if (
    url.origin !== PLACEHOLDER_ORIGIN ||
    PROTOCOL_RELATIVE.test(url.pathname) ||
    url.pathname.replace(TRAILING_SLASHES, '') === AppRoute.Login
  ) {
    return AppRoute.Patients;
  }
  return `${url.pathname}${url.search}`;
}
