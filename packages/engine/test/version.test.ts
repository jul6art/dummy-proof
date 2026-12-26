import { readFile } from 'node:fs/promises';
import { engineVersion } from '@dummy-proof/engine';
import { expect, it } from 'vitest';

it('exposes the version its package declares', async () => {
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  expect(engineVersion).toBe(manifest.version);
});
