import type { Role } from '@pms/contracts';

/** Claims the API signs and verifies. HS256, iss pms-api, aud pms-web, exp from JWT_TTL. */
export interface JwtClaims {
  sub: string;
  email: string;
  role: Role;
}

export const JWT_ISSUER = 'pms-api';
export const JWT_AUDIENCE = 'pms-web';
export const JWT_ALGORITHM = 'HS256';
