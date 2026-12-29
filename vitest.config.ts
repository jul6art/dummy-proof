import { defineConfig } from 'vitest/config';

/** A program takes much longer to start on Windows, and most of these tests start many. A runner has two processors. */
const patience = process.platform === 'win32' ? 4 : process.env.CI ? 3 : 1;
const project = (name: string, root: string, testTimeout = 5_000) => ({
  test: {
    ...{ name, root, include: ['test/**/*.test.ts'] },
    ...{ testTimeout: testTimeout * patience, hookTimeout: 10_000 * patience },
  },
});

export default defineConfig({
  test: {
    projects: [
      // Each step starts git, or an agent: many programs, on a machine that does something else.
      project('engine', 'packages/engine', 20_000),
      project('plugin', 'packages/plugin', 20_000),
      project('pack-core', 'packages/pack-core'),
      // The real tools read a project, several times.
      project('pack-web-typescript', 'packages/pack-web-typescript', 60_000),
      project('desktop', 'packages/app', 20_000),
      project('tools', 'tools'),
    ],
  },
});
