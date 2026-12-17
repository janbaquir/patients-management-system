import { describe, expect, it } from 'vitest';
import { can, Permission, PERMISSIONS, Role } from './permissions.js';

describe('can', () => {
  it.each(PERMISSIONS[Role.Admin])('lets admin %s', (permission) => {
    expect(can(Role.Admin, permission)).toBe(true);
  });

  it('lets user read only', () => {
    expect(can(Role.User, Permission.PatientsRead)).toBe(true);
    expect(can(Role.User, Permission.PatientsCreate)).toBe(false);
    expect(can(Role.User, Permission.PatientsUpdate)).toBe(false);
    expect(can(Role.User, Permission.PatientsDelete)).toBe(false);
  });

  it.each(['guest', 'constructor', 'toString', '__proto__'])(
    'denies an unknown role (%s) instead of throwing',
    (role) => {
      expect(can(role as Role, Permission.PatientsRead)).toBe(false);
    },
  );
});
