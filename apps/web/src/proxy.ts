import { type NextRequest, NextResponse } from 'next/server';
import { AppRoute, loginUrl, PATHNAME_HEADER } from '@/lib/routes';
import { sessionCookieName } from '@/lib/session';

/**
 * Optimistic redirects only. This is NOT an authorization boundary (Next's own advice): pages
 * call requireSession() and the BFF checks the cookie; the API verifies every token.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasCookie = request.cookies.has(sessionCookieName());
  if (!hasCookie && pathname.startsWith(AppRoute.Patients)) {
    return NextResponse.redirect(new URL(loginUrl(`${pathname}${search}`), request.url));
  }
  const forwarded = new Headers(request.headers);
  forwarded.set(PATHNAME_HEADER, `${pathname}${search}`);
  return NextResponse.next({ request: { headers: forwarded } });
}

export const config = {
  // Pages only: never the BFF, Next internals or static files.
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
