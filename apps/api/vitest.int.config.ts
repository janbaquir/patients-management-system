import { defineConfig } from 'vitest/config';

/** Integration tests: the real app against a throwaway PostgreSQL 18 (Testcontainers). */
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    include: ['test/**/*.int-spec.ts'],
    globalSetup: ['test/global-setup.ts'],
    fileParallelism: false, // one database, and some files truncate it
    testTimeout: 20_000,
    hookTimeout: 120_000,
  },
});
