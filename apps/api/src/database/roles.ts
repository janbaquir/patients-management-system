import { Role } from '@pms/contracts';
import { Role as DbRole } from '../generated/prisma/enums.js';

/**
 * Prisma's Role and the contracts' Role hold the same strings. These exhaustive maps make the
 * compiler prove it, so a role added on one side and not the other fails the build.
 */
export const roleFromDb: Readonly<Record<DbRole, Role>> = {
  [DbRole.admin]: Role.Admin,
  [DbRole.user]: Role.User,
};

export const roleToDb: Readonly<Record<Role, DbRole>> = {
  [Role.Admin]: DbRole.admin,
  [Role.User]: DbRole.user,
};
