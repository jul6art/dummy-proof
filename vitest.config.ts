import { defineConfig } from 'vitest/config';

const project = (name: string, root: string, more: { testTimeout?: number } = {}) => ({
  test: { name, root, include: ['test/**/*.test.ts'], ...more },
});

export default defineConfig({
  test: {
    projects: [
      project('engine', 'packages/engine'),
      // Each step of the agent starts a program there: many of them, on a machine that does something else.
      project('plugin', 'packages/plugin', { testTimeout: 20_000 }),
      project('pack-core', 'packages/pack-core'),
      project('desktop', 'packages/app'),
      project('tools', 'tools'),
    ],
  },
});
