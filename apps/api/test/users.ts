import { Role } from '@pms/contracts';
/** bcrypt's minimum cost: the tests hash often and need no real protection. */
export const TEST_BCRYPT_COST = 4;

/** The two accounts every integration test can log in as (inserted once by the global setup). */
export const TEST_USERS = {
  admin: {
    id: '00000000-0000-4000-8000-00000000000a',
    email: 'admin@test.local',
    password: 'admin-test-password',
    role: Role.Admin,
  },
  user: {
    id: '00000000-0000-4000-8000-00000000000b',
    email: 'user@test.local',
    password: 'user-test-password',
    role: Role.User,
  },
} as const;
