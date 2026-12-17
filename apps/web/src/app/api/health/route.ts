import { CacheDirective, HealthStatus, HttpHeader } from '@pms/contracts';
import { NextResponse } from 'next/server';

/** Liveness of the web server itself; no dependencies. */
export function GET() {
  return NextResponse.json(
    { status: HealthStatus.Ok },
    { headers: { [HttpHeader.CacheControl]: CacheDirective.NoStore } },
  );
}
