import { ApiPath, CacheDirective, ErrorCode, HealthStatus, HttpHeader } from '@pms/contracts';
import { NextResponse } from 'next/server';
import { env } from '@/lib/env';
import { HttpStatus } from '@/lib/http-status';
import { problem } from '@/lib/problem';
import { requestIdFrom } from '@/lib/request-id';
import { BffPath } from '@/lib/routes';

/** Deep readiness: web → API → database. 200 only when the API says the database answers. */
export async function GET(req: Request) {
  const requestId = requestIdFrom(req.headers.get(HttpHeader.RequestId));
  try {
    const res = await fetch(new URL(ApiPath.HealthReady, env().API_URL), {
      headers: { [HttpHeader.RequestId]: requestId },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(env().UPSTREAM_TIMEOUT_MS),
    });
    if (res.ok) {
      return NextResponse.json(
        { status: HealthStatus.Ok },
        { headers: { [HttpHeader.CacheControl]: CacheDirective.NoStore } },
      );
    }
  } catch {
    // falls through to 503
  }
  return problem(
    HttpStatus.ServiceUnavailable,
    ErrorCode.DependencyUnavailable,
    requestId,
    BffPath.HealthReady,
    'The API or its database is not ready.',
  );
}
