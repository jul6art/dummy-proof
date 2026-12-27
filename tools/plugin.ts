// Makes the four programs of the plugin, one file each: the agent runs them where nothing is installed.
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { word } from './word.ts';

const dist = fileURLToPath(new URL('../packages/plugin/dist/', import.meta.url));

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
