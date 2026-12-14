import { defineConfig } from 'vitest/config';

export const TEST_DATABASE_URL = 'postgresql://foodloop:foodloop@localhost:5433/foodloop_test';

export default defineConfig({
  test: {
    env: { DATABASE_URL: TEST_DATABASE_URL, NODE_ENV: 'test', JWT_SECRET: 'test-secret' },
    globalSetup: './test/global-setup.js',
    fileParallelism: false, // all files share one test database
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
