import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const testDb = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/stub_test';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'server-only': fileURLToPath(new URL('./tests/stubs/empty.ts', import.meta.url)),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    globalSetup: ['tests/integration/global-setup.ts'],
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 60000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDb,
      STUB_DISABLE_RATE_LIMIT: 'true',
      STUB_DISABLE_PROVIDER_LOG: 'true',
      TMDB_READ_ACCESS_TOKEN: '',
      TMDB_API_KEY: '',
    },
  },
});
