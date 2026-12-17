/** The two accounts every integration test can log in as (inserted once by the global setup). */
export const TEST_USERS = {
  admin: {
    id: '00000000-0000-4000-8000-00000000000a',
    email: 'admin@test.local',
    password: 'admin-test-password',
    role: 'admin',
  },
  user: {
    id: '00000000-0000-4000-8000-00000000000b',
    email: 'user@test.local',
    password: 'user-test-password',
    role: 'user',
  },
} as const;
