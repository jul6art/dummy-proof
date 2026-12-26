import { defineConfig } from '@playwright/test';

// No retry: a test that passes on its second run says the app is unstable, and a retry would hide it.
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.e2e.ts',
  outputDir: '../test-results',
  timeout: 15_000,
  // Each test starts its own app, on its own data.
  fullyParallel: true,
  retries: 0,
  forbidOnly: true,
  reporter: [['list'], ['json']],
});
