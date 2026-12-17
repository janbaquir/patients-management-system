import { HttpStatus } from '@nestjs/common';
import { ErrorCode, Role } from '@pms/contracts';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcrypt';
import { ProblemException } from '../common/problem.js';
import { durationToSeconds, type Env } from '../config/env.js';
import type { PrismaService } from '../database/prisma.service.js';
import { AuthService } from './auth.service.js';
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER } from './jwt.js';

const SECRET = 'unit-test-secret-0123456789abcdef0123';
const TTL_SECONDS = durationToSeconds('30m');
const jwt = new JwtService({
  secret: SECRET,
  signOptions: {
    algorithm: JWT_ALGORITHM,
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    expiresIn: TTL_SECONDS,
  },
});
const config = new ConfigService<Env, true>({ BCRYPT_COST: 4 });

async function makeService(
  user: { id: string; email: string; role: Role; password: string } | null,
) {
  const passwordHash = user ? await bcrypt.hash(user.password, 4) : '';
  const prisma = {
    user: { findUnique: vi.fn().mockResolvedValue(user ? { ...user, passwordHash } : null) },
  } as unknown as PrismaService;
  const service = new AuthService(prisma, jwt, config);
  await service.onModuleInit();
  return service;
}

const ada = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'ada@example.com',
  role: Role.Admin as const,
  password: 'right-password',
};

describe('AuthService.login', () => {
  afterEach(() => vi.restoreAllMocks());

  it('still runs a bcrypt compare for an unknown email (same timing as a wrong password)', async () => {
    const service = await makeService(null);
    const compare = vi.spyOn(bcrypt, 'compare');
    await expect(service.login({ email: 'nobody@example.com', password: 'x' })).rejects.toThrow(
      ProblemException,
    );
    expect(compare).toHaveBeenCalledTimes(1);
    // Against a real bcrypt hash at the configured cost (4 here), not an empty string.
    expect(compare.mock.calls[0]?.[1]).toMatch(/^\$2[aby]\$04\$.{53}$/);
  });

  it('rejects a wrong password with the same generic 401', async () => {
    const service = await makeService(ada);
    const error = await service
      .login({ email: ada.email, password: 'wrong' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProblemException);
    expect(error).toMatchObject({
      errorCode: ErrorCode.InvalidCredentials,
      detail: 'Invalid email or password.',
    });
    expect((error as ProblemException).getStatus()).toBe(HttpStatus.UNAUTHORIZED);
  });

  it('signs a token with the right claims, issuer, audience and expiry', async () => {
    const service = await makeService(ada);
    const result = await service.login({ email: ada.email, password: ada.password });
    expect(result.user).toEqual({ email: ada.email, role: Role.Admin });
    const claims = await jwt.verifyAsync<Record<string, unknown>>(result.token, {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      algorithms: [JWT_ALGORITHM],
    });
    expect(claims).toMatchObject({
      sub: ada.id,
      email: ada.email,
      role: Role.Admin,
      iss: JWT_ISSUER,
      aud: JWT_AUDIENCE,
    });
    expect(Number(claims['exp']) - Number(claims['iat'])).toBe(TTL_SECONDS);
    expect(claims).not.toHaveProperty('passwordHash');
  });
});
