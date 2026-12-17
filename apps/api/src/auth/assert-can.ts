import { can, type Permission } from '@pms/contracts';
import { ProblemException } from '../common/problem.js';
import type { Actor } from './decorators.js';

/**
 * The authoritative permission check. Services call it first, so every caller (HTTP, jobs,
 * future endpoints) gets the same rules; the HTTP guard is only the first line.
 */
export function assertCan(actor: Actor, permission: Permission): void {
  if (!can(actor.role, permission)) {
    throw new ProblemException(403, 'forbidden', 'You do not have permission to do this.');
  }
}
