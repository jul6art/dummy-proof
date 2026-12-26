import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createProject } from '@dummy-proof/engine';
import { openReading } from '@dummy-proof/engine/person';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { foldersOf, ProgressReader, ProjectList } from '../electron/projects.ts';

let folder: string;
let file: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'projects-'));
  file = join(folder, 'projects.json');
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const day = (n: number) => new Date(Date.UTC(2026, 0, n));

it('keeps the folders, the last opened first, and nothing else about them', () => {
  const list = new ProjectList(file);
  list.opened('/work/clinic', day(1));
  list.opened('/work/stock', day(2));
  list.opened('/work/clinic', day(3));
  expect(new ProjectList(file).all().map(({ name }) => name)).toEqual(['clinic', 'stock']);
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual([
    { path: '/work/clinic', name: 'clinic', lastOpened: '2026-01-03T00:00:00.000Z' },
    { path: '/work/stock', name: 'stock', lastOpened: '2026-01-02T00:00:00.000Z' },
  ]);
});

it('forgets a folder', () => {
  const list = new ProjectList(file);
  list.opened('/work/clinic', day(1));
  list.forget('/work/clinic');
  expect(list.all()).toEqual([]);
  expect(new ProjectList(file).all()).toEqual([]);
});

it('starts without a list, or with what is readable of a damaged one', () => {
  expect(new ProjectList(file).all()).toEqual([]);
  writeFileSync(file, '[{ "path": "/wo');
  expect(new ProjectList(file).all()).toEqual([]);
  const good = { path: '/work/stock', name: 'stock', lastOpened: '2026-01-02T00:00:00.000Z' };
  writeFileSync(
    file,
    JSON.stringify([null, 3, { path: 7 }, { path: 'relative', name: 'x', lastOpened: '' }, good]),
  );
  expect(new ProjectList(file).all()).toEqual([good]);
});

describe('a message that names a folder', () => {
  it('is accepted when the person chose it, now or before', () => {
    const list = new ProjectList(file);
    list.opened('/work/clinic', day(1));
    list.chosen('/work/stock');
    expect(list.check('/work/clinic')).toBe('/work/clinic');
    expect(list.check('/work/stock')).toBe('/work/stock');
    // Choosing is not opening: nothing is kept of it.
    expect(new ProjectList(file).all().map(({ name }) => name)).toEqual(['clinic']);
  });

  it.each([
    undefined,
    null,
    '',
    7,
    '/',
    '/work',
    '/work/other',
    '/work/clinic/',
    '/work/clinic/../other',
    'clinic',
    ['/work/clinic'],
    { path: '/work/clinic' },
  ])('is refused otherwise: %j', (message) => {
    const list = new ProjectList(file);
    list.opened('/work/clinic', day(1));
    expect(() => list.check(message)).toThrow('Not a chosen folder');
  });
});

describe('reading where the projects are', () => {
  it('does not let a folder that never answers hold the others', async () => {
    const read = vi.fn((path: string) =>
      path === '/share/gone' ? new Promise<undefined>(() => {}) : Promise.resolve({ stage: 4 }),
    );
    const reader = new ProgressReader(read, 50);
    const all = () => Promise.all(['/share/gone', '/work/clinic'].map((path) => reader.of(path)));
    expect(await all()).toEqual([undefined, { stage: 4 }]);
    // Each read left waiting takes a thread of the process: there is one at most for a folder.
    expect(await all()).toEqual([undefined, { stage: 4 }]);
    expect(read.mock.calls.map(([path]) => path)).toEqual(['/share/gone', '/work/clinic', '/work/clinic']);
  });

  it('asks a slow folder again once it has answered', async () => {
    let answer = (_: { stage: number }) => {};
    const read = vi.fn(() => new Promise<{ stage: number }>((done) => (answer = done)));
    const reader = new ProgressReader(read, 50);
    expect(await reader.of('/share/slow')).toBeUndefined();
    answer({ stage: 2 });
    await vi.waitFor(() => expect(reader.waiting).toBe(0));
    const second = reader.of('/share/slow');
    answer({ stage: 3 });
    expect(await second).toEqual({ stage: 3 });
  });
});

describe('the folders opened to an agent', () => {
  it('are the ones of its project that are still there', async () => {
    const work = realpathSync(mkdtempSync(join(tmpdir(), 'folders-')));
    try {
      const [root = '', model = '', gone = ''] = ['clinic', 'model', 'gone'].map((name) => join(work, name));
      for (const path of [root, model, gone]) mkdirSync(path);
      writeFileSync(join(gone, 'rules.md'), '');
      const label = { en: 'The brief', fr: 'Le brief' };
      const made = await createProject(root, {
        documents: 'repository',
        checklist: [{ id: 'brief', label, expects: { type: 'file', path: 'docs/history.md' } }],
      });
      const project = { ...made, agreements: join(work, 'agreements.json') };
      expect(await foldersOf(project)).toEqual([]);
      await openReading(project, model, 'model');
      await openReading(project, gone, 'rules');
      // The agent starts with folders. It is let in the file by its plugin.
      await openReading(project, join(gone, 'rules.md'), 'rules');
      expect(await foldersOf(project)).toEqual([model, gone]);
      rmSync(gone, { recursive: true });
      expect(await foldersOf(project)).toEqual([model]);
      // The list came with the project, and nobody opened anything here.
      expect(await foldersOf(made)).toEqual([]);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
});
