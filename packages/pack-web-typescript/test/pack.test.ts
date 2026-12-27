import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commandsOf, compose, readPack } from '@dummy-proof/engine';
import { expect, it } from 'vitest';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const [core, web] = await Promise.all([at('../../pack-core'), at('..')].map(readPack));
if (!core || !web) throw new Error('No pack');
const kit = (path: string) => web.kit.files.find((one) => one.path === path)?.texts ?? {};

it('holds data and no code outside its tests', () => {
  const list = ['ls-files', '--cached', '--others', '--exclude-standard', '-z'];
  const files = execFileSync('git', list, { cwd: at('..'), encoding: 'utf8' })
    .split('\0')
    .filter(Boolean);
  const shipped = files.filter((file) => !file.startsWith('test/'));
  expect(shipped).toContain('README.md');
  expect(shipped.filter((file) => !['.json', '.md', '.txt', '.yaml'].includes(extname(file)))).toEqual([]);
});

it('adds its boxes to the gate of a batch, and takes nothing away from the neutral ones', () => {
  const [alone, both] = [compose([core]), compose([core, web])];
  expect(both.stages).toEqual(alone.stages);
  const added = both.batch.filter(({ id }) => ['types', 'lint', 'coverage'].includes(id));
  expect(both.batch.filter((one) => !added.includes(one))).toEqual(alone.batch);
  expect(added).toHaveLength(3);
  expect(both.batch.at(-1)?.id).toBe('commit');
  // It downloads nothing, and starts no script that the project could have changed.
  for (const { command } of commandsOf(web)) expect(command.slice(0, 3)).toEqual(['npx', '--no', '--']);
});

it('says everything in English and in French', () => {
  const texts = [web.description, ...web.batch.map(({ label }) => label as Record<string, string>)];
  expect(web.languages).toEqual(['en', 'fr']);
  expect(texts.filter(({ en, fr }) => !fr || en === fr)).toEqual([]);
});

it('keeps all that the neutral kit says, in the files that it has instead', () => {
  for (const { path, texts } of web.kit.files) {
    const before = core.kit.files.find((one) => one.path === path)?.texts ?? {};
    for (const [language, text] of Object.entries(before)) {
      const lines = new Set(texts[language]?.split('\n'));
      expect(text.split('\n').filter((line) => !lines.has(line))).toEqual([]);
    }
  }
  expect(kit('CLAUDE.md').en).toContain('`docs/claude/typescript.md`');
  // A project that had code before has its own settings: the agent reads these ones when a batch puts the tools in place.
  expect(web.kit.files.filter(({ adopted }) => adopted !== false)).toEqual([]);
  const its = web.kit.files.filter(({ path }) => path !== 'CLAUDE.md' && path !== '.gitignore');
  expect(web.documents).toEqual(its.map(({ path, texts }) => ({ path, texts })));
});

it('has the versions of this repository, but the compiler, that the pages of the app hold back', async () => {
  const read = async (path: string) => JSON.parse(await readFile(at(path), 'utf8')).devDependencies;
  const [ours, { typescript, ...its }] = [
    await read('../../../package.json'),
    JSON.parse(kit('package.json').en ?? '').devDependencies,
  ];
  expect(Object.keys(its)).toHaveLength(4);
  expect(ours).toMatchObject(its);
  expect(typescript).toMatch(/^\d+\.\d+\.\d+$/);
});
