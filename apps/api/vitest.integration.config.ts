import path from 'node:path';
import dotenv from 'dotenv';
import { defineConfig } from 'vitest/config';

// Load root .env for DATABASE_URL etc. (tests run from apps/api, root .env is two levels up)
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

// Relax rate limit for test env to avoid 429s during integration runs
process.env.NODE_ENV = process.env.NODE_ENV ?? 'test';
process.env.RATE_LIMIT_MAX = process.env.RATE_LIMIT_MAX ?? '10000';

export default defineConfig({
  resolve: {
    alias: {
      '@firstweeks/shared': path.resolve(__dirname, '../../packages/shared/dist'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/integration/**/*.test.ts'],
    setupFiles: ['tests/integration/setup.ts'],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
