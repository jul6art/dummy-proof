import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { projectsIn } from '../electron/finding.ts';

let work: string;
beforeEach(() => {
  work = realpathSync.native(mkdtempSync(join(tmpdir(), 'finding-')));
});
afterEach(() => rmSync(work, { recursive: true, force: true, maxRetries: 10 }));

const folder = (...names: string[]) => mkdirSync(join(work, ...names), { recursive: true });
const found = async (from = work) =>
  (await projectsIn(from)).map((path) => relative(work, path).replaceAll('\\', '/')).sort();

it('finds the projects of a folder, and the ones that are kept together one level below', async () => {
  folder('clinic', '.git');
  folder('stock', '.dummy-proof');
  // The repository of a worktree is a file.
  folder('stock-next');
  writeFileSync(join(work, 'stock-next/.git'), 'gitdir: ../stock/.git');
  folder('libraries', 'dates', '.git');
  folder('libraries', 'deep', 'deeper', '.git');
  folder('notes');
  writeFileSync(join(work, 'todo.md'), '');
  expect(await found()).toEqual(['clinic', 'libraries/dates', 'stock', 'stock-next']);
  // Nothing is written there.
  expect(readdirSync(join(work, 'clinic'))).toEqual(['.git']);
});

it('leaves out what is hidden, installed, or a link', async () => {
  for (const name of ['.cache', 'node_modules', 'vendor', 'Library']) folder(name, 'package', '.git');
  folder('clinic', '.git');
  folder('shop', 'node_modules', '.git');
  // On Windows, a link to a folder asks for a right that nobody has: this kind asks for none.
  symlinkSync(join(work, 'clinic'), join(work, 'same'), 'junction');
  expect(await found()).toEqual(['clinic']);
});

it('takes the folder itself when it is a project, and says nothing of what it has inside', async () => {
  folder('clinic', '.git');
  folder('clinic', 'packages', 'dates', '.git');
  expect(await found(join(work, 'clinic'))).toEqual(['clinic']);
});

it('finds nothing in a folder that has none, or that is gone', async () => {
  folder('notes');
  expect(await found()).toEqual([]);
  expect(await found(join(work, 'gone'))).toEqual([]);
});

it('stops before it has read a whole disk', async () => {
  for (let i = 0; i < 520; i++) folder(i % 2 ? 'odd' : '', `p${i}`, '.git');
  expect(await found()).toHaveLength(500);
});
