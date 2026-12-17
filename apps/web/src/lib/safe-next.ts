import { AppRoute } from '@/lib/routes';

/**
 * Only same-origin paths may be a post-login destination: "/patients?page=2" yes; "//evil.com",
 * "/\evil.com", "https://evil.com" and the login page itself fall back to the patients list.
 */
export function safeNext(next: unknown): string {
  if (typeof next !== 'string' || !next.startsWith('/')) return AppRoute.Patients;
  if (next.startsWith('//') || next.startsWith('/\\')) return AppRoute.Patients;
  const url = new URL(next, 'http://same-origin.invalid');
  if (url.origin !== 'http://same-origin.invalid' || url.pathname === AppRoute.Login) {
    return AppRoute.Patients;
  }
  return `${url.pathname}${url.search}`;
}
