export enum Role {
  Admin = 'admin',
  User = 'user',
}
export const ROLES: readonly Role[] = Object.values(Role);

export enum Permission {
  PatientsRead = 'patients:read',
  PatientsCreate = 'patients:create',
  PatientsUpdate = 'patients:update',
  PatientsDelete = 'patients:delete',
}

/** Admin manages patients; user views only. The UI reads the same map, so it never drifts. */
export const PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  [Role.Admin]: [
    Permission.PatientsRead,
    Permission.PatientsCreate,
    Permission.PatientsUpdate,
    Permission.PatientsDelete,
  ],
  [Role.User]: [Permission.PatientsRead],
};

/** The single source of truth for "may this role do that?", used by the API guards and the UI. */
export function can(role: Role, permission: Permission): boolean {
  // An unknown role (a stale token, a bad row, even 'constructor') gets nothing: default deny.
  return Object.hasOwn(PERMISSIONS, role) && PERMISSIONS[role].includes(permission);
}
