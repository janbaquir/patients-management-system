export const ROLES = ['admin', 'user'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = {
  admin: ['patients:read', 'patients:create', 'patients:update', 'patients:delete'],
  user: ['patients:read'],
} as const satisfies Record<Role, readonly string[]>;

export type Permission = (typeof PERMISSIONS)['admin'][number];

/** The single source of truth for "may this role do that?", used by the API guards and the UI. */
export function can(role: Role, permission: Permission): boolean {
  // An unknown role (a stale token, a bad row) gets nothing: default deny, never a crash.
  const granted = (PERMISSIONS as Record<string, readonly Permission[] | undefined>)[role];
  return granted?.includes(permission) ?? false;
}
