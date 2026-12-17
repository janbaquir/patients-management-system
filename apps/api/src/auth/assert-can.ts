import { HttpStatus } from '@nestjs/common';
import { can, ErrorCode, type Permission } from '@pms/contracts';
import { ProblemException } from '../common/problem.js';
import type { Actor } from './decorators.js';

export const forbidden = () =>
  new ProblemException(
    HttpStatus.FORBIDDEN,
    ErrorCode.Forbidden,
    'You do not have permission to do this.',
  );

/**
 * The authoritative permission check. Services call it first, so every caller (HTTP, jobs,
 * future endpoints) gets the same rules; the HTTP guard is only the first line.
 */
export function assertCan(actor: Actor, permission: Permission): void {
  if (!can(actor.role, permission)) throw forbidden();
}
