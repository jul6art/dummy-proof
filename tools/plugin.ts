// Makes the four programs of the plugin, one file each: the agent runs them where nothing is installed.
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { gatherPlugin } from './plugin-files.ts';
import { word } from './word.ts';

const plugin = fileURLToPath(new URL('../packages/plugin/', import.meta.url));
const dist = join(plugin, 'dist/');

await build({
  entryPoints: {
    hook: `${dist}hook.js`,
    server: `${dist}server.js`,
    guard: `${dist}guard.js`,
    status: `${dist}status.js`,
  },
  outdir: dist,
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  // The one dependency that is not a module of Node is written in the older form.
  banner: {
    js: `// ${word}\nimport { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);`,
  },
  legalComments: 'linked',
  logLevel: 'warning',
});

// Windows starts them in another way: there, the agent is given this copy.
if (process.platform === 'win32') {
  await rm(join(dist, 'windows'), { recursive: true, force: true });
  await gatherPlugin(plugin, join(dist, 'windows'));
}
