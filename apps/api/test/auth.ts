import { JwtService } from '@nestjs/jwt';
import { AuthScheme, HttpHeader } from '@pms/contracts';
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER } from '../src/auth/jwt.js';
import { durationToSeconds } from '../src/config/env.js';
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
      algorithm: JWT_ALGORITHM,
      issuer: overrides.issuer ?? JWT_ISSUER,
      audience: overrides.audience ?? JWT_AUDIENCE,
      expiresIn: overrides.expiresIn ?? durationToSeconds(TEST_ENV.JWT_TTL),
    },
  );
}

export const bearer = (token: string) => ({
  [HttpHeader.Authorization]: `${AuthScheme.Bearer} ${token}`,
});
