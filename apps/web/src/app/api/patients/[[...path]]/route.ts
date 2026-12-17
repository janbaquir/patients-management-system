import { randomUUID } from 'node:crypto';
import {
  ApiPath,
  AuthScheme,
  ErrorCode,
  HttpHeader,
  MediaType,
  PatientId,
  patientPath,
  REQUEST_ID_PATTERN,
} from '@pms/contracts';
import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/dal';
import { env } from '@/lib/env';
import { HttpStatus } from '@/lib/http-status';
import { problem } from '@/lib/problem';
import { bffPatientPath } from '@/lib/routes';
import { clearSessionCookie, SessionProblem } from '@/lib/session';

/** Patient bodies are five short fields; anything near this size is not a real request. */
const MAX_BODY_BYTES = 64 * 1024;
const FORWARDED_REQUEST_HEADERS = [HttpHeader.ContentType, HttpHeader.IfMatch] as const;
const FORWARDED_RESPONSE_HEADERS = [
  HttpHeader.ContentType,
  HttpHeader.ETag,
  HttpHeader.RetryAfter,
  HttpHeader.RequestId,
  HttpHeader.CacheControl,
] as const;

enum Method {
  Get = 'GET',
  Post = 'POST',
  Put = 'PUT',
  Delete = 'DELETE',
}
const WRITES = new Set<string>([Method.Post, Method.Put]);
const SAME_ORIGIN = 'same-origin';
const TIMEOUT_ERROR = 'TimeoutError';

const SESSION_ERROR: Record<SessionProblem, ErrorCode> = {
  [SessionProblem.Missing]: ErrorCode.MissingCredentials,
  [SessionProblem.Invalid]: ErrorCode.InvalidToken,
  [SessionProblem.Expired]: ErrorCode.TokenExpired,
};

/** OWASP: SameSite is defence in depth only; check Fetch Metadata, else the configured Origin. */
/** Reads at most MAX_BODY_BYTES, so a chunked body without Content-Length can't exhaust memory. */
async function readBody(req: NextRequest): Promise<string | null> {
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function isSameOrigin(req: NextRequest): boolean {
  const site = req.headers.get(HttpHeader.SecFetchSite);
  if (site) return site === SAME_ORIGIN;
  return req.headers.get(HttpHeader.Origin) === env().APP_ORIGIN;
}

/** The first X-Forwarded-For address (set by NGINX), so API logs show the real client. */
const clientIp = (req: NextRequest) =>
  req.headers.get(HttpHeader.ForwardedFor)?.split(',')[0]?.trim() || undefined;

/**
 * The browser's only way to the API: /api/patients[/id] → {API_URL}/patients[/id] with the
 * session's bearer token. Allowlisted paths, same-origin writes, bounded bodies and a timeout.
 * Any 401 (ours or the API's) also deletes the session cookie.
 */
async function forward(
  req: NextRequest,
  { params }: { params: Promise<{ path?: string[] }> },
): Promise<NextResponse> {
  // NGINX's id when there is one, so its access log, this response and the API's log share it.
  const incomingId = req.headers.get(HttpHeader.RequestId);
  const requestId = incomingId && REQUEST_ID_PATTERN.test(incomingId) ? incomingId : randomUUID();
  const instance = req.nextUrl.pathname;
  const fail = (status: HttpStatus, code: ErrorCode, detail?: string, headers?: HeadersInit) =>
    problem(status, code, requestId, instance, detail, headers);

  const { path = [] } = await params;
  const [id] = path;
  if (path.length > 1 || (id !== undefined && !PatientId.safeParse(id).success)) {
    return fail(HttpStatus.NotFound, ErrorCode.NotFound);
  }
  if (req.method !== Method.Get && !isSameOrigin(req)) {
    return fail(
      HttpStatus.Forbidden,
      ErrorCode.CrossSiteRequest,
      'Cross-site requests are refused.',
    );
  }
  const write = WRITES.has(req.method);
  if (write && !req.headers.get(HttpHeader.ContentType)?.startsWith(MediaType.Json)) {
    return fail(HttpStatus.UnsupportedMediaType, ErrorCode.UnsupportedMediaType, 'Send JSON.');
  }
  if (Number(req.headers.get(HttpHeader.ContentLength) ?? 0) > MAX_BODY_BYTES) {
    return fail(HttpStatus.PayloadTooLarge, ErrorCode.PayloadTooLarge);
  }

  const body = write ? await readBody(req) : undefined;
  if (body === null) return fail(HttpStatus.PayloadTooLarge, ErrorCode.PayloadTooLarge);

  const session = await getSession();
  if (!('session' in session)) {
    const res = fail(
      HttpStatus.Unauthorized,
      SESSION_ERROR[session.problem],
      'Sign in to continue.',
    );
    await clearSessionCookie();
    return res;
  }

  const upstream = new URL(id ? patientPath(id) : ApiPath.Patients, env().API_URL);
  if (req.method === Method.Get && !id) upstream.search = req.nextUrl.search;
  const headers = new Headers({
    [HttpHeader.Authorization]: `${AuthScheme.Bearer} ${session.session.token}`,
    [HttpHeader.RequestId]: requestId,
    [HttpHeader.Accept]: MediaType.Json,
  });
  const ip = clientIp(req);
  if (ip) headers.set(HttpHeader.ForwardedFor, ip);
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }

  let up: Response;
  try {
    up = await fetch(upstream, {
      method: req.method,
      headers,
      body,
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(env().UPSTREAM_TIMEOUT_MS),
    });
  } catch (err) {
    return err instanceof Error && err.name === TIMEOUT_ERROR
      ? fail(
          HttpStatus.GatewayTimeout,
          ErrorCode.UpstreamTimeout,
          'The server took too long to respond.',
        )
      : fail(HttpStatus.BadGateway, ErrorCode.UpstreamUnavailable, 'The server is unreachable.');
  }

  const out = new Headers();
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = up.headers.get(name);
    if (value) out.set(name, value);
  }
  if (up.status === (HttpStatus.Created as number)) {
    const location = up.headers.get(HttpHeader.Location);
    const createdId = location?.split('/').at(-1);
    if (createdId) out.set(HttpHeader.Location, bffPatientPath(createdId));
  }
  const res = new NextResponse(up.body, { status: up.status, headers: out });
  if (up.status === (HttpStatus.Unauthorized as number)) await clearSessionCookie();
  return res;
}

export { forward as GET, forward as POST, forward as PUT, forward as DELETE };
export const dynamic = 'force-dynamic';
