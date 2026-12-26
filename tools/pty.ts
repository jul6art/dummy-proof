// node-pty 1.1.0 is published without the right to run its macOS helper: no terminal opens without it.
import { chmod, glob } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const prebuilds = fileURLToPath(new URL('../node_modules/node-pty/prebuilds/', import.meta.url));
for await (const helper of glob('darwin-*/spawn-helper', { cwd: prebuilds })) {
  await chmod(`${prebuilds}${helper}`, 0o755);
}
