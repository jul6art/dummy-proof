import { defineConfig } from '@playwright/test';
import { patience } from './patience.ts';

/** The packages themselves, once `npm run dist` has made them: the gate tries the sources. */
export default defineConfig({
  testDir: '.',
  testMatch: 'packaged.check.ts',
  globalSetup: './keys.ts',
  outputDir: '../test-results/packaged',
  // An installer has a disk to fill.
  timeout: 120_000 * patience,
  retries: 0,
  forbidOnly: true,
  // One at a time: they install the same app.
  workers: 1,
  reporter: [['list']],
});
