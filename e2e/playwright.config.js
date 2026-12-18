// Browser walkthroughs (#19). They drive the Chrome already installed on this machine
// (channel 'chrome'), so nothing is downloaded. Run with: npm run e2e
// The dev servers (db, api, web) are reused when running, else started with npm run dev.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1, // one shared database: walkthroughs run one at a time
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    channel: process.env.E2E_CHANNEL || 'chrome',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev',
    cwd: '..',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
