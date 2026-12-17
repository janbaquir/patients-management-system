import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Permission, Role } from '@pms/contracts';
import type { Request } from 'express';

/** The authenticated caller, loaded from the database by JwtAuthGuard. */
export interface Actor {
  id: string;
  email: string;
  role: Role;
}

export const IS_PUBLIC = 'pms:isPublic';
export const REQUIRED_PERMISSION = 'pms:permission';

/** Opts a route out of authentication (login and health only). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** The permission a route needs. A protected route without one is refused (fails closed). */
export const RequirePermission = (permission: Permission) =>
  SetMetadata(REQUIRED_PERMISSION, permission);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Actor =>
    ctx.switchToHttp().getRequest<Request & { user: Actor }>().user,
);
