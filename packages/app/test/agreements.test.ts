import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProject } from '@dummy-proof/engine';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Workspaces } from '../electron/workspaces.ts';

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
const box = `boxes:\n  - id: audit\n    label: { en: The audit }\n    expects: { type: command, command: [node, audit.mjs], prints: ok }\n`;
let work: string;
let root: string;
const put = (path: string, text: string) => writeFileSync(join(root, '.dummy-proof/pack', path), text);
const keeper = () =>
  new Workspaces(join(work, 'agreements.json'), { core, packs: join(work, 'packs') }, () => {});

beforeEach(async () => {
  work = realpathSync.native(mkdtempSync(join(tmpdir(), 'packs-')));
  root = join(work, 'clinic');
  mkdirSync(root);
  const label = { en: 'The brief', fr: 'Le brief' };
  const expects = { type: 'file' as const, path: 'docs/history.md' };
  await createProject(root, { documents: 'repository', checklist: [{ id: 'brief', label, expects }] });
});
afterEach(() => rmSync(work, { recursive: true, force: true, maxRetries: 10 }));

it('shows the pack of a project with its commands until it is taken, as it was shown', async () => {
  expect(await keeper().waiting(root)).toBeUndefined();
  mkdirSync(join(root, '.dummy-proof/pack'));
  put('pack.yaml', "format: 1\nname: house\nversion: '2'\nlanguages: [en]\ndescription: { en: Ours }\n");
  put('batch.yaml', box);
  const packs = keeper();
  const shown = await packs.waiting(root);
  expect(shown).toEqual({
    pack: { name: 'house', version: '2', description: { en: 'Ours' } },
    commands: [['node', 'audit.mjs']],
    print: expect.any(String),
  });
  const print = shown?.print ?? '';

  // Changed between what was shown and the click.
  put('batch.yaml', box.replace('audit.mjs', 'other.mjs'));
  expect(await packs.agree(root, print)).toBe(false);
  put('batch.yaml', box);
  expect(await packs.agree(root, print)).toBe(true);
  expect(await packs.waiting(root)).toBeUndefined();
  // Kept by the app, not by the project: a clone does not bring its own agreement.
  expect(JSON.parse(readFileSync(join(work, 'agreements.json'), 'utf8'))).toEqual({
    n: 1,
    projects: { [root]: { pack: expect.any(String), commands: [['node', 'audit.mjs']], reads: [] } },
  });
  expect(await keeper().waiting(root)).toBeUndefined();

  // A command that comes later is asked about alone, and the pack stays taken.
  const stage = join(root, '.dummy-proof/stages/0.yaml');
  const before = readFileSync(stage, 'utf8');
  writeFileSync(
    stage,
    before.replace(
      /type: file\n\s*path: .*/,
      'type: command\n      command: [node, lint.mjs]\n      prints: ok',
    ),
  );
  const later = await packs.waiting(root);
  expect(later).toEqual({ commands: [['node', 'lint.mjs']], print: expect.any(String) });
  expect(await packs.agree(root, later?.print ?? '')).toBe(true);
  expect(await keeper().waiting(root)).toBeUndefined();

  put('batch.yaml', box.replace('audit.mjs', 'other.mjs'));
  expect(await keeper().waiting(root)).toMatchObject({ commands: [['node', 'other.mjs']] });
});

it('says that a pack cannot be read, and nothing of a folder that is no project', async () => {
  mkdirSync(join(root, '.dummy-proof/pack'));
  put('pack.yaml', 'format: 1\n');
  await expect(keeper().waiting(root)).rejects.toThrow();
  expect(await keeper().waiting(work)).toBeUndefined();
  expect(await keeper().agree(work, 'p1')).toBe(false);
});
