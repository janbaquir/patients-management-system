/** Pages of the web app. */
export enum AppRoute {
  Home = '/',
  Login = '/login',
  Patients = '/patients',
}

/** The BFF's own routes (same origin; the browser never talks to the API directly). */
export enum BffPath {
  Patients = '/api/patients',
  Health = '/api/health',
  HealthReady = '/api/health/ready',
}

/** Query parameters the login page understands. */
export enum LoginParam {
  Next = 'next',
  Reason = 'reason',
}

export enum LoginReason {
  Expired = 'expired',
}

export const patientRoute = (id: string) => `${AppRoute.Patients}/${id}`;
export const bffPatientPath = (id: string) => `${BffPath.Patients}/${id}`;

/** /login?next=<path>[&reason=expired] */
export function loginUrl(next?: string, reason?: LoginReason): string {
  const params = new URLSearchParams();
  if (next) params.set(LoginParam.Next, next);
  if (reason) params.set(LoginParam.Reason, reason);
  const query = params.toString();
  return query ? `${AppRoute.Login}?${query}` : AppRoute.Login;
}

/** Header set by proxy.ts so server components know the path to come back to after login. */
export const PATHNAME_HEADER = 'x-pathname';
