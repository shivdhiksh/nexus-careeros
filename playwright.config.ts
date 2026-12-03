import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './client/e2e',
  timeout: 45_000,
  retries: 0,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
    headless: true,
  },
  webServer: {
    command: 'npm run build:e2e --workspace=client && npx tsx server/src/e2eTestServer.ts',
    env: { NEXUS_E2E: '1' },
    url: 'http://127.0.0.1:4173/api/health',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
