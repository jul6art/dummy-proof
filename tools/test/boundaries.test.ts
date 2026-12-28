import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const config = fileURLToPath(new URL('../../biome.json', import.meta.url));
const biome = createRequire(import.meta.url).resolve('@biomejs/biome/bin/biome');
let root: string;

// The files are written outside the repository, so that a run cut short leaves nothing in it.
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'boundaries-'));
  await copyFile(config, join(root, 'biome.json'));
});
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 10 }));

const lint = async (file: string, imported: string) => {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), `import { a } from '${imported}';\n\nconsole.log(a);\n`);
  return spawnSync(process.execPath, [biome, 'lint', '--colors=off', '--vcs-enabled=false', '.'], {
    cwd: root,
    encoding: 'utf8',
  });
};

describe('what a package may import', () => {
  it.each([
    ['packages/engine/src/a.ts', 'electron'],
    ['packages/engine/src/a.ts', '@angular/core'],
    ['packages/engine/src/a.ts', '@dummy-proof/plugin'],
    ['packages/engine/src/a.ts', '@dummy-proof/app'],
    ['packages/plugin/src/a.ts', 'electron'],
    ['packages/plugin/src/a.ts', '@angular/core'],
    ['packages/plugin/src/a.ts', '@dummy-proof/app'],
    ['packages/plugin/src/a.ts', '@dummy-proof/engine/person'],
    ['packages/plugin/src/a.ts', '../../engine/src/person.ts'],
  ])('%s cannot import %s', async (file, imported) => {
    const result = await lint(file, imported);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('noRestrictedImports');
  });

  it.each([
    ['packages/engine/src/a.ts', 'node:fs'],
    ['packages/plugin/src/a.ts', '@dummy-proof/engine'],
    ['packages/app/electron/a.ts', 'electron'],
    ['packages/app/electron/a.ts', '@dummy-proof/engine/person'],
  ])('%s can import %s', async (file, imported) => {
    const result = await lint(file, imported);
    expect(result.stderr).not.toContain('noRestrictedImports');
    expect(result.status).toBe(0);
  });
});
