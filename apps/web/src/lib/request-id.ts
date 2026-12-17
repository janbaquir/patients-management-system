import { randomUUID } from 'node:crypto';
import { REQUEST_ID_PATTERN } from '@pms/contracts';

/**
 * The request id to send to the API: NGINX's x-request-id when it is well formed, otherwise a new
 * one. NGINX's access log, the API's log and the reference users see then share one id.
 */
export function requestIdFrom(incoming: string | null | undefined): string {
  return incoming && REQUEST_ID_PATTERN.test(incoming) ? incoming : randomUUID();
}
