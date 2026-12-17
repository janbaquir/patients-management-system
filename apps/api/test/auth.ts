import { JwtService } from '@nestjs/jwt';
import { TEST_ENV } from './app.js';
import { TEST_USERS } from './users.js';

type Overrides = {
  secret?: string;
  issuer?: string;
  audience?: string;
  expiresIn?: number;
  sub?: string;
};

/** A bearer token for one of the test users, signed like the API does unless overridden. */
export function tokenFor(role: keyof typeof TEST_USERS, overrides: Overrides = {}): string {
  const user = TEST_USERS[role];
  return new JwtService().sign(
    { sub: overrides.sub ?? user.id, email: user.email, role: user.role },
    {
      secret: overrides.secret ?? TEST_ENV.JWT_SECRET,
      algorithm: 'HS256',
      issuer: overrides.issuer ?? 'pms-api',
      audience: overrides.audience ?? 'pms-web',
      expiresIn: overrides.expiresIn ?? 1800,
    },
  );
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
