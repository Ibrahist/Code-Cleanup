import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  retries: 0,
  use: {
    baseURL: 'http://127.0.0.1:3100',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3100',
    url: 'http://127.0.0.1:3100/api/health',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: {
      CODE_CLEANUP_MODE: 'local',
      ALLOWED_SCAN_ROOT: '../../samples',
      DATABASE_URL: './data/e2e-cleanup.db',
    },
  },
});
