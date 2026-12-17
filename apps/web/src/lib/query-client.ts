import { ErrorCode } from '@pms/contracts';
import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError, NETWORK_ERROR_STATUS } from '@/lib/api-client';
import { HttpStatus } from '@/lib/http-status';
import { LoginReason, loginUrl } from '@/lib/routes';

/** 502/504 come from the BFF, 503 from the API; 429 only happens on login, which isn't a query. */
const RETRYABLE = new Set<number>([
  NETWORK_ERROR_STATUS,
  HttpStatus.BadGateway,
  HttpStatus.ServiceUnavailable,
  HttpStatus.GatewayTimeout,
]);
export const MAX_QUERY_RETRIES = 3;
const STALE_TIME_MS = 30_000;
const MAX_RETRY_AFTER_MS = 10_000;
const BACKOFF_BASE_MS = 1000;
const MAX_BACKOFF_MS = 8000;

let redirecting = false;

/** Session gone (expired, revoked, tampered): one hard redirect to login, however many queries fail. */
export function redirectToLogin(reason?: LoginReason): void {
  if (redirecting) return;
  redirecting = true;
  window.location.assign(loginUrl(`${window.location.pathname}${window.location.search}`, reason));
}

function onError(error: unknown): void {
  if (!(error instanceof ApiError)) return;
  if (error.status === (HttpStatus.Unauthorized as number)) {
    redirectToLogin(error.errorCode === ErrorCode.TokenExpired ? LoginReason.Expired : undefined);
  } else if (error.status === (HttpStatus.Forbidden as number)) {
    toast.error('You do not have permission to do that.');
  }
}

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        staleTime: STALE_TIME_MS,
        retry: (failures, error) =>
          error instanceof ApiError && RETRYABLE.has(error.status) && failures < MAX_QUERY_RETRIES,
        retryDelay: (attempt, error) =>
          error instanceof ApiError && error.retryAfterMs
            ? Math.min(error.retryAfterMs, MAX_RETRY_AFTER_MS)
            : Math.random() * Math.min(BACKOFF_BASE_MS * 2 ** attempt, MAX_BACKOFF_MS),
      },
      // Never retry a write automatically; the UI offers a manual Retry.
      mutations: { retry: false },
    },
  });
}
