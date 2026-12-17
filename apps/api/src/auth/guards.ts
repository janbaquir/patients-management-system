import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { can, type Permission } from '@pms/contracts';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { z } from 'zod';
import { ProblemException } from '../common/problem.js';
import { PrismaService } from '../database/prisma.service.js';
import { type Actor, IS_PUBLIC, REQUIRED_PERMISSION } from './decorators.js';
import type { JwtClaims } from './jwt.js';

type AuthedRequest = Request & { user?: Actor };

const unauthorized = (
  errorCode: 'missing_credentials' | 'invalid_token' | 'token_expired',
  detail: string,
) =>
  new ProblemException(401, errorCode, detail, {
    'WWW-Authenticate':
      errorCode === 'missing_credentials'
        ? 'Bearer realm="pms"'
        : 'Bearer realm="pms", error="invalid_token"',
  });

const Subject = z.guid();

/**
 * Global guard 1 of 2: every route needs a valid bearer token unless it is @Public().
 * It verifies algorithm, issuer, audience and expiry, then loads the user, so a deleted account
 * or a changed role takes effect immediately.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly logger: PinoLogger,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (
      this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
        context.getHandler(),
        context.getClass(),
      ])
    ) {
      return true;
    }
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const match = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '');
    if (!match?.[1]) throw unauthorized('missing_credentials', 'Sign in to continue.');

    let claims: JwtClaims;
    try {
      claims = await this.jwt.verifyAsync<JwtClaims>(match[1]);
    } catch (err) {
      if (err instanceof Error && err.name === 'TokenExpiredError') {
        throw unauthorized('token_expired', 'Your session has expired. Sign in again.');
      }
      throw unauthorized('invalid_token', 'Your session is not valid. Sign in again.');
    }

    const sub = Subject.safeParse(claims.sub);
    const user = sub.success
      ? await this.prisma.user.findUnique({
          where: { id: sub.data },
          select: { id: true, email: true, role: true },
        })
      : null;
    if (!user) throw unauthorized('invalid_token', 'Your session is not valid. Sign in again.');

    req.user = user;
    this.logger.assign({ userId: user.id, role: user.role });
    return true;
  }
}

/** Global guard 2 of 2: the route's @RequirePermission must be granted to the caller's role. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const permission = this.reflector.getAllAndOverride<Permission | undefined>(
      REQUIRED_PERMISSION,
      targets,
    );
    const { user } = context.switchToHttp().getRequest<AuthedRequest>();
    // No decorator means no access, even for admin: a forgotten @RequirePermission fails closed.
    if (!permission || !user || !can(user.role, permission)) {
      throw new ProblemException(403, 'forbidden', 'You do not have permission to do this.');
    }
    return true;
  }
}
