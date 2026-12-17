export const ROLES = ["admin", "user"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = {
  admin: [
    "patients:read",
    "patients:create",
    "patients:update",
    "patients:delete",
  ],
  user: ["patients:read"],
} as const satisfies Record<Role, readonly string[]>;

export type Permission = (typeof PERMISSIONS)["admin"][number];

/** The single source of truth for "may this role do that?", used by the API guards and the UI. */
export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[role] as readonly Permission[]).includes(permission);
}
