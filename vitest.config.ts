import { defineConfig } from 'vitest/config';

const project = (name: string, root: string, more: { testTimeout?: number } = {}) => ({
  test: { name, root, include: ['test/**/*.test.ts'], ...more },
});

export default defineConfig({
  test: {
    projects: [
      // Each step starts git, or an agent: many programs, on a machine that does something else.
      project('engine', 'packages/engine', { testTimeout: 20_000 }),
      project('plugin', 'packages/plugin', { testTimeout: 20_000 }),
      project('pack-core', 'packages/pack-core'),
      // The real tools read a project, several times.
      project('pack-web-typescript', 'packages/pack-web-typescript', { testTimeout: 60_000 }),
      project('desktop', 'packages/app', { testTimeout: 20_000 }),
      project('tools', 'tools'),
    ],
  },
});
