import { execSync } from 'node:child_process';
import { TEST_DATABASE_URL } from '../vitest.config.js';

// Bring the test database up to the latest migration before any test runs.
// Needs the local database running: `npm run db` (or `npm run dev`).
export default function setup() {
  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: 'pipe',
  });
}
