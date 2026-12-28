import { defineConfig } from '@playwright/test';
import { patience } from './patience.ts';

// No retry: a test that passes on its second run says the app is unstable, and a retry would hide it.
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.e2e.ts',
  globalSetup: './keys.ts',
  // The references are cut from the mockups: a run never writes them.
  snapshotPathTemplate: '{testDir}/references/{arg}{ext}',
  updateSnapshots: 'none',
  outputDir: '../test-results',
  // A machine that is busy is slow, and that is not a failure: nothing passes for having been waited for longer.
  timeout: 30_000 * patience,
  expect: { timeout: 10_000 * patience },
  // Each test starts its own app, on its own data.
  fullyParallel: true,
  retries: 0,
  forbidOnly: true,
  reporter: [['list'], ['json']],
});
