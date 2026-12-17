import { CacheDirective, HealthStatus, HttpHeader } from '@pms/contracts';
import { NextResponse } from 'next/server';
import { env } from '@/lib/env';

export const dynamic = 'force-dynamic';

/** Liveness of the web server itself, and the commit it runs (the deploy waits for it). */
export function GET() {
  return NextResponse.json(
    { status: HealthStatus.Ok, sha: env().GIT_SHA },
    { headers: { [HttpHeader.CacheControl]: CacheDirective.NoStore } },
  );
}
