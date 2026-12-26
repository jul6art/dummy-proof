import { defineConfig } from 'vitest/config';

const project = (name: string, root: string) => ({
  test: { name, root, include: ['test/**/*.test.ts'] },
});

export default defineConfig({
  test: {
    projects: [
      project('engine', 'packages/engine'),
      project('plugin', 'packages/plugin'),
      project('pack-core', 'packages/pack-core'),
      project('desktop', 'packages/app'),
      project('tools', 'tools'),
    ],
  },
});
