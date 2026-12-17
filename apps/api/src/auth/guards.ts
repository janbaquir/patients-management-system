import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService, TokenExpiredError } from '@nestjs/jwt';
import { AuthScheme, can, ErrorCode, HttpHeader, type Permission } from '@pms/contracts';
import type { Request } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { z } from 'zod';
import { ProblemException } from '../common/problem.js';
import { PrismaService } from '../database/prisma.service.js';
import { roleFromDb } from '../database/roles.js';
import { forbidden } from './assert-can.js';
import { type Actor, IS_PUBLIC, REQUIRED_PERMISSION } from './decorators.js';
import { AUTH_REALM, BearerError, type JwtClaims } from './jwt.js';

type AuthedRequest = Request & { user?: Actor };

const BEARER_TOKEN = new RegExp(`^${AuthScheme.Bearer} (\\S+)$`);

/** RFC 6750: a missing token gets a bare challenge; a rejected one also names the error. */
function challenge(errorCode: ErrorCode): string {
  const base = `${AuthScheme.Bearer} realm="${AUTH_REALM}"`;
  return errorCode === ErrorCode.MissingCredentials
    ? base
    : `${base}, error="${BearerError.InvalidToken}"`;
}

const unauthorized = (
  errorCode: ErrorCode.MissingCredentials | ErrorCode.InvalidToken | ErrorCode.TokenExpired,
  detail: string,
) =>
  new ProblemException(HttpStatus.UNAUTHORIZED, errorCode, detail, {
    [HttpHeader.WwwAuthenticate]: challenge(errorCode),
  });
const SIGN_IN_AGAIN = 'Your session is not valid. Sign in again.';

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
    const match = BEARER_TOKEN.exec(req.headers[HttpHeader.Authorization] ?? '');
    if (!match?.[1]) throw unauthorized(ErrorCode.MissingCredentials, 'Sign in to continue.');

    let claims: JwtClaims;
    try {
      claims = await this.jwt.verifyAsync<JwtClaims>(match[1]);
    } catch (err) {
      if (err instanceof TokenExpiredError) {
        throw unauthorized(ErrorCode.TokenExpired, 'Your session has expired. Sign in again.');
      }
      throw unauthorized(ErrorCode.InvalidToken, SIGN_IN_AGAIN);
    }

    const sub = Subject.safeParse(claims.sub);
    const user = sub.success
      ? await this.prisma.user.findUnique({
          where: { id: sub.data },
          select: { id: true, email: true, role: true },
        })
      : null;
    if (!user) throw unauthorized(ErrorCode.InvalidToken, SIGN_IN_AGAIN);

    req.user = { ...user, role: roleFromDb[user.role] };
    this.logger.assign({ userId: user.id, role: req.user.role });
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
    if (!permission || !user || !can(user.role, permission)) throw forbidden();
    return true;
  }
}
