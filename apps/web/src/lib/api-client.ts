import { ErrorCode, type FieldError, HttpHeader, MediaType, ProblemBody } from '@pms/contracts';
import type { z } from 'zod';
import { HttpStatus } from '@/lib/http-status';

/** Every browser request gives up after this long, even if the BFF never answers. */
const REQUEST_TIMEOUT_MS = 10_000;
const MS_PER_SECOND = 1000;
/** status 0 = the request never got an HTTP answer (offline, DNS, aborted by the timeout). */
export const NETWORK_ERROR_STATUS = 0;
const TIMEOUT_ERROR = 'TimeoutError';
const ABORT_ERROR = 'AbortError';

/** A failed call, normalized from problem+json (or from a network failure). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly errorCode: ErrorCode | undefined,
    message: string,
    readonly requestId?: string,
    readonly retryAfterMs?: number,
    readonly fieldErrors: FieldError[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Short reference for support: the first 8 characters of the request id. */
  get reference(): string | undefined {
    return this.requestId?.slice(0, 8);
  }
}

const FALLBACK_MESSAGE: Partial<Record<number, string>> = {
  [NETWORK_ERROR_STATUS]: 'Could not reach the server. Check your connection.',
  [HttpStatus.BadGateway]: 'The server is unreachable right now.',
  [HttpStatus.ServiceUnavailable]: 'The service is temporarily unavailable.',
  [HttpStatus.GatewayTimeout]: 'The server took too long to respond.',
};

async function toApiError(res: Response): Promise<ApiError> {
  const retryAfter = Number(res.headers.get(HttpHeader.RetryAfter));
  const retryAfterMs = retryAfter > 0 ? retryAfter * MS_PER_SECOND : undefined;
  const parsed = ProblemBody.safeParse(await res.json().catch(() => undefined));
  if (!parsed.success) {
    return new ApiError(
      res.status,
      undefined,
      FALLBACK_MESSAGE[res.status] ?? `Request failed (${res.status}).`,
      res.headers.get(HttpHeader.RequestId) ?? undefined,
      retryAfterMs,
    );
  }
  const problem = parsed.data;
  return new ApiError(
    res.status,
    problem.errorCode,
    problem.detail ?? FALLBACK_MESSAGE[res.status] ?? problem.title,
    problem.requestId,
    retryAfterMs,
    problem.errors,
  );
}

export interface RequestOptions<T> {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  /** Validates the success body, so a contract drift fails loudly instead of rendering junk. */
  schema: z.ZodType<T>;
}

/**
 * AbortSignal.any, with a fallback for browsers that lack it (Safari < 17.4, Chrome < 116,
 * Firefox < 124 are inside Next's default targets).
 */
function anySignal(signals: AbortSignal[]): AbortSignal {
  if (typeof AbortSignal.any === 'function') return AbortSignal.any(signals);
  const controller = new AbortController();
  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      break;
    }
    signal.addEventListener('abort', () => controller.abort(signal.reason), {
      once: true,
      signal: controller.signal,
    });
  }
  return controller.signal;
}

/** fetch for the BFF: same origin, JSON in and out, problem+json errors, 10 s timeout. */
export async function apiFetch<T>(path: string, options: RequestOptions<T>): Promise<T> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = options.signal ? anySignal([options.signal, timeout]) : timeout;
  let res: Response;
  try {
    res = await fetch(path, {
      method: options.method ?? 'GET',
      headers:
        options.body === undefined
          ? { [HttpHeader.Accept]: MediaType.Json }
          : { [HttpHeader.Accept]: MediaType.Json, [HttpHeader.ContentType]: MediaType.Json },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal,
      credentials: 'same-origin',
    });
  } catch (err) {
    // A query that TanStack cancelled (new search, unmount) is not an error to show.
    if (err instanceof Error && err.name === ABORT_ERROR && options.signal?.aborted) throw err;
    const timedOut = err instanceof Error && err.name === TIMEOUT_ERROR;
    throw new ApiError(
      NETWORK_ERROR_STATUS,
      timedOut ? ErrorCode.UpstreamTimeout : ErrorCode.UpstreamUnavailable,
      timedOut
        ? FALLBACK_MESSAGE[HttpStatus.GatewayTimeout]!
        : FALLBACK_MESSAGE[NETWORK_ERROR_STATUS]!,
    );
  }
  if (!res.ok) throw await toApiError(res);
  return options.schema.parse(await res.json());
}
