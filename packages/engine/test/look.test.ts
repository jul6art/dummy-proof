import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  countChanged,
  fileSeen,
  filesOf,
  imageSeen,
  type Project,
  startBatch,
  whereIs,
} from '@dummy-proof/engine';
import { describe, expect, it } from 'vitest';
import { boxes, developed, made, write } from './helpers/developed.ts';
import { folder, start } from './helpers/project.ts';
import { git, repository } from './helpers/repository.ts';
import { spies } from './helpers/spies.ts';

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
const commit = (project: Project, message: string) => {
  git(project, 'add', '-A');
  git(project, 'commit', '-qm', message);
};
const put = async (project: Project, path: string, words: string | Buffer) =>
  writeFile(join(project.root, path), words);

/** A project whose files are all in a commit. */
async function clean(): Promise<Project> {
  const project = await repository({ ready: { type: 'file', path: 'ready.md' } });
  await write(project, 'code/b.ts', 'one\ntwo\nthree\n');
  await write(project, 'code/old.ts', 'gone\n');
  commit(project, 'Start');
  return project;
}

describe('the files that have changed', () => {
  it('are since the last commit when no batch is at work: new, gone and changed, with their lines', async () => {
    const project = await clean();
    expect(await filesOf(project)).toMatchObject({
      choices: [{ key: 'commit', kind: 'commit' }],
      since: 'commit',
      changed: [],
      isCut: false,
    });
    expect(await countChanged(project)).toBe(0);
    await write(project, 'code/b.ts', 'one\n2\nthree\nfour\n');
    // Windows has no file of the first name.
    const strange = process.platform === 'win32' ? 'notes/a name é.md' : 'notes/a name\twith "signs" é.md';
    await write(project, strange, 'a\nb');
    await rm(join(project.root, 'code/old.ts'));
    await put(project, 'logo.png', png);
    git(project, 'add', 'logo.png');
    const { changed, all } = await filesOf(project);
    expect(changed).toEqual([
      { path: 'code/b.ts', how: 'changed', added: 2, removed: 1 },
      { path: 'code/old.ts', how: 'gone', added: 0, removed: 1 },
      { path: 'logo.png', how: 'new' },
      { path: strange, how: 'new', added: 2, removed: 0 },
    ]);
    expect(await countChanged(project)).toBe(4);
    expect(all).toContain(strange);
    expect(all).not.toContain('code/old.ts');
    const seen = await fileSeen(project, 'code/b.ts', { since: 'commit' });
    expect(seen).toMatchObject({ kind: 'text', before: 'one\ntwo\nthree\n', now: 'one\n2\nthree\nfour\n' });
    expect(await fileSeen(project, strange, { since: 'commit' })).toMatchObject({
      kind: 'text',
      now: 'a\nb',
    });
    const gone = await fileSeen(project, 'code/old.ts', { since: 'commit' });
    expect(gone).toMatchObject({ kind: 'text', before: 'gone\n' });
    expect(gone.now).toBeUndefined();
    // One taken out of git and left on the disk is there.
    git(project, 'rm', '-q', '--cached', 'code/a.ts');
    expect((await filesOf(project)).changed).toContainEqual({ path: 'code/a.ts', how: 'changed' });
  });

  it('are all of them before the first commit', async () => {
    const project = await repository({ ready: { type: 'file', path: 'ready.md' } });
    const { changed, choices } = await filesOf(project);
    expect(choices).toEqual([{ key: 'commit', kind: 'commit' }]);
    expect(changed).toContainEqual({ path: 'code/a.ts', how: 'new', added: 1, removed: 0 });
    const seen = await fileSeen(project, 'code/a.ts', { since: 'commit' });
    expect([seen.before, seen.now]).toEqual([undefined, 'export {};\n']);
  });

  it('are the ones of the batch at work, then of a batch that is over, once all is committed', async () => {
    const project = await developed('base');
    // All is in its commit: what somebody wants to read is what it did.
    const over = await filesOf(project);
    expect(over.since).toBe('closed:base');
    expect(over.choices).toEqual([
      { key: 'commit', kind: 'commit' },
      { key: 'closed:base', kind: 'closed', batch: 'base' },
    ]);
    expect(over.changed).toContainEqual({ path: 'src/base.js', how: 'new', added: 1, removed: 0 });
    expect(over.changed.some(({ path }) => path.startsWith('.dummy-proof'))).toBe(false);

    await startBatch(project, 'slots', boxes);
    await write(project, 'src/base.js', 'base\nslots\n');
    const now = await filesOf(project);
    expect([now.since, now.choices[0]]).toEqual(['batch', { key: 'batch', kind: 'batch', batch: 'slots' }]);
    expect(now.changed).toEqual([{ path: 'src/base.js', how: 'changed', added: 1, removed: 0 }]);
    expect(await countChanged(project)).toBe(1);
    // A commit in the middle of a batch hides nothing of it.
    commit(project, 'wip: slots');
    expect((await filesOf(project)).changed).toHaveLength(1);
    expect((await filesOf(project, 'commit')).changed).toEqual([]);

    // The one that is over is read as it was then, whatever came since.
    const old = await fileSeen(project, 'src/base.js', { since: 'closed:base' });
    expect([old.before, old.now, old.stamp]).toEqual([undefined, 'base\n', undefined]);
    await made(project, 'slots');
    expect((await filesOf(project)).choices.map(({ key }) => key)).toEqual([
      'commit',
      'closed:slots',
      'closed:base',
    ]);
    // Nobody can ask for another one.
    expect((await filesOf(project, 'closed:nothing')).since).toBe('closed:slots');
  });

  it('say that one is not as it was when it was read', async () => {
    const project = await clean();
    const seen = await fileSeen(project, 'code/b.ts', { since: 'commit' });
    expect((await filesOf(project, undefined, 'code/b.ts')).stamp).toBe(seen.stamp);
    await write(project, 'code/b.ts', 'other\n');
    expect((await filesOf(project, undefined, 'code/b.ts')).stamp).not.toBe(seen.stamp);
    await rm(join(project.root, 'code/b.ts'));
    const gone = await filesOf(project, undefined, 'code/b.ts');
    expect([gone.stamp, gone.base]).toEqual([undefined, seen.base]);
    // A commit changes what it is compared with.
    commit(project, 'two');
    expect((await filesOf(project, 'commit', 'code/b.ts')).base).not.toBe(seen.base);
  });
});

describe('all the files', () => {
  it('are there without what git leaves out, that nobody reads by its name either', async () => {
    const project = await clean();
    await write(project, 'out/built.js', 'built');
    await write(project, '.gitignore', 'out/\n.env\n');
    await write(project, '.env', 'KEY=1');
    const { all } = await filesOf(project);
    expect(all).toContain('code/a.ts');
    expect(all).toContain('.dummy-proof/project.yaml');
    expect(all.filter((path) => /^out|\.env|^\.git\//.test(path))).toEqual([]);
    for (const path of ['.env', 'out/built.js', '.git/config', 'nowhere.ts', 'code']) {
      expect(await fileSeen(project, path, { isShown: true }), path).toMatchObject({ kind: 'none' });
      expect(await whereIs(project, path), path).toBeUndefined();
    }
    expect(await whereIs(project, 'code/a.ts')).toBe(join(project.root, 'code/a.ts'));
  });

  it('are there without a repository too, where nobody knows what has changed', async () => {
    const project = await start();
    await write(project, 'src/a.ts', 'a\n');
    const seen = await filesOf(project);
    expect(seen).toMatchObject({ choices: [], changed: [], isCut: false });
    expect(seen.all).toContain('src/a.ts');
    expect(seen.since).toBeUndefined();
    expect(await countChanged(project)).toBe(0);
    expect(await fileSeen(project, 'src/a.ts')).toMatchObject({ kind: 'text', now: 'a\n' });
  });

  it('can be ten thousand', async () => {
    const project = await clean();
    await mkdir(join(project.root, 'many'));
    for (let i = 0; i < 10_000; i += 500)
      await Promise.all(Array.from({ length: 500 }, (_, j) => put(project, `many/${i + j}.txt`, 'a\n')));
    const { all, changed, isCut } = await filesOf(project);
    expect([changed.length, isCut]).toEqual([10_000, false]);
    expect(all.length).toBeGreaterThan(10_000);
    // Not all of them are read to have their lines counted.
    expect(changed.filter(({ added }) => added === 1)).toHaveLength(300);
  }, 60_000);
});

describe('a file that is looked at', () => {
  it('is an image, a drawing with its text, or what nobody reads here', async () => {
    const project = await clean();
    await put(project, 'logo.png', png);
    // Its name says one thing, and its bytes another.
    await put(project, 'photo.png', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]));
    await put(project, 'mark.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
    await put(project, 'data.bin', Buffer.from([1, 0, 2]));
    await put(project, 'long.txt', 'a'.repeat(1024 * 1024 + 1));
    const seen = (path: string) => fileSeen(project, path, { since: 'commit' });
    expect(await seen('logo.png')).toMatchObject({ kind: 'image', images: { before: false, now: true } });
    expect(await seen('mark.svg')).toMatchObject({ kind: 'text', images: { before: false, now: true } });
    expect(await seen('data.bin')).toMatchObject({ kind: 'other', bytes: 3 });
    const long = await seen('long.txt');
    expect(long).toMatchObject({ kind: 'heavy', bytes: 1024 * 1024 + 1 });
    expect(long.now).toBeUndefined();
    const type = async (path: string) => (await imageSeen(project, path, 'now'))?.type;
    expect(await type('photo.png')).toBe('image/jpeg');
    expect(await type('mark.svg')).toBe('image/svg+xml');
    expect(await type('code/a.ts')).toBeUndefined();
    expect((await imageSeen(project, 'logo.png', 'now'))?.bytes.equals(png)).toBe(true);
    commit(project, 'The images');
    await put(project, 'logo.png', Buffer.concat([png, Buffer.from('more')]));
    expect(await seen('logo.png')).toMatchObject({ images: { before: true, now: true } });
    expect((await imageSeen(project, 'logo.png', 'before', 'commit'))?.bytes.equals(png)).toBe(true);
  });

  it('is told by its lines, and not by how git or a system ends them', async () => {
    const project = await clean();
    await write(project, 'code/b.ts', '\ufeffone\r\ntwo\r\nthree\r\n');
    const seen = await fileSeen(project, 'code/b.ts', { since: 'commit' });
    expect(seen.now).toBe(seen.before);
  });

  it('is not shown when it keeps keys, until the person says so', async () => {
    const project = await clean();
    const key = `ghp_${'a1B2'.repeat(9)}`;
    await put(project, '.env', 'NAME=clinic\n');
    await write(project, 'code/secrets.ts', 'export const names = [];\n');
    await write(project, 'secrets.yaml', `token: ${key}\n`);
    git(project, 'add', '-f', '.env');
    for (const path of ['.env', 'secrets.yaml']) {
      const seen = await fileSeen(project, path, { since: 'commit' });
      expect(seen, path).toMatchObject({ kind: 'keys' });
      expect(JSON.stringify(seen)).not.toMatch(/clinic|ghp_/);
      expect(await fileSeen(project, path, { since: 'commit', isShown: true })).toMatchObject({
        kind: 'text',
      });
    }
    // Only its name is the one of a file of keys.
    expect(await fileSeen(project, 'code/secrets.ts')).toMatchObject({ kind: 'text' });
  });

  it.skipIf(process.platform === 'win32')('is never out of the project, nor behind a link', async () => {
    const project = await clean();
    const outside = await folder();
    await writeFile(join(outside, 'mine.txt'), 'What is mine\n');
    await symlink(join(outside, 'mine.txt'), join(project.root, 'link.txt'));
    await symlink(outside, join(project.root, 'folder'));
    const seen = await fileSeen(project, 'link.txt', { since: 'commit' });
    expect(seen).toMatchObject({ kind: 'link', leadsTo: join(outside, 'mine.txt') });
    expect(seen.now).toBeUndefined();
    expect(await imageSeen(project, 'link.txt', 'now')).toBeUndefined();
    for (const path of ['folder/mine.txt', '../mine.txt', join(outside, 'mine.txt'), '..', '.', '', 'a\0b'])
      await expect(fileSeen(project, path, { isShown: true }), path).rejects.toMatchObject({
        code: 'outside',
      });
  });

  it('is read without running what the repository names, and nothing is written', async () => {
    const project = await clean();
    await settled(project);
    const { spy, seen } = await spies();
    const settings: [string, string][] = [
      ['filter.spy.clean', await spy('clean')],
      ['filter.spy.smudge', await spy('smudge')],
      ['diff.external', await spy('external')],
      ['diff.spy.command', await spy('command')],
      ['diff.spy.textconv', await spy('textconv')],
      ['core.fsmonitor', await spy('fsmonitor')],
    ];
    for (const [name, value] of settings) git(project, 'config', name, value);
    await mkdir(join(project.root, '.git/info'), { recursive: true });
    await put(project, '.git/info/attributes', '* filter=spy diff=spy\n');
    await write(project, 'code/b.ts', 'changed\n');
    const before = await marksOf(project.root);
    const { changed } = await filesOf(project);
    expect(changed.map(({ path }) => path)).toContain('code/b.ts');
    await fileSeen(project, 'code/b.ts', { since: 'commit' });
    await countChanged(project);
    await whereIs(project, 'code/b.ts');
    expect(await seen()).toEqual([]);
    expect(await marksOf(project.root)).toEqual(before);
  });
});

/** What git writes by itself the first time that it is asked something is there already. */
async function settled(project: Project): Promise<void> {
  await filesOf(project);
  git(project, 'status');
}

/** Each file of a folder and its content, the ones of git too. */
async function marksOf(root: string): Promise<Record<string, string>> {
  const all: Record<string, string> = {};
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const at = join(entry.parentPath, entry.name);
    all[at] = createHash('sha256')
      .update(await readFile(at))
      .digest('hex');
  }
  return all;
}
