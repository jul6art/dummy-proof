import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setVersion, versionsIn } from '../version.ts';

const here = fileURLToPath(new URL('../..', import.meta.url));
let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'version-'));
  const files = [...new Set((await versionsIn(here)).map(({ file }) => file.split(' ')[0] ?? ''))];
  for (const file of [...files, 'README.md']) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await cp(join(here, file), join(root, file));
  }
});
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 10 }));

describe('the version', () => {
  it('is one, for the app, the plugin and the packs', async () => {
    const said = await versionsIn(here);
    const files = new Set(said.map(({ file }) => file));
    for (const one of [
      'app/package.json',
      'plugin/.claude-plugin/plugin.json',
      'pack-core/pack.yaml',
      'pack-web-typescript/pack.yaml',
    ])
      expect(files).toContain(`packages/${one}`);
    expect(new Set(said.map(({ version }) => version)).size).toBe(1);
  });

  it('is changed everywhere at once, the badge of the README too, and nothing else is', async () => {
    const badge = (version: string) => `![v](https://img.shields.io/badge/version-${version}-101418)`;
    const other = '![s](https://img.shields.io/badge/status-in%20design-FFC400)';
    const [{ version: now } = { version: '' }] = await versionsIn(here);
    await writeFile(join(root, 'README.md'), `${badge(now)}\n${other}\n`);
    const before = await readFile(join(root, 'package-lock.json'), 'utf8');
    await setVersion(root, '1.2.3');
    const said = await versionsIn(root);
    expect(new Set(said.map(({ version }) => version))).toEqual(new Set(['1.2.3']));
    expect(await readFile(join(root, 'README.md'), 'utf8')).toBe(`${badge('1.2.3')}\n${other}\n`);
    const lines = (await readFile(join(root, 'package-lock.json'), 'utf8')).split('\n');
    const changed = before.split('\n').filter((line, i) => line !== lines[i]);
    expect(changed.length).toBeGreaterThan(0);
    expect(changed.filter((line) => !line.includes(`"${now}"`))).toEqual([]);
    await expect(setVersion(root, 'v1.2.3')).rejects.toThrow('Not a version');
  });
});
