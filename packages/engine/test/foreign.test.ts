import { execFileSync, spawnSync } from 'node:child_process';
import { access, chmod, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  gateOf,
  noteCommits,
  openProject,
  type Project,
  refusalAtCommit,
  secretPlaces,
  whereOf,
} from '@dummy-proof/engine';
import { returnsOf, returnTo } from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { developed, read, write } from './helpers/developed.ts';
import { folder, put, start } from './helpers/project.ts';
import { git, repository } from './helpers/repository.ts';

const base64 = (words: string) => Buffer.from(words).toString('base64');

describe('a project that somebody cloned', () => {
  /** What the repository holds, and what is in the folder of the person once they have cloned it. */
  async function cloned(undo: string): Promise<Project> {
    const project = await start();
    await writeFile(join(project.root, 'notes.txt'), 'What I wrote\n');
    await put(project, 'undo.tmp', undo);
    git(project, 'init', '-q');
    git(project, 'add', '-Af');
    git(project, 'commit', '-qm', 'Yours');
    const root = join(await folder(), 'clone');
    execFileSync('git', ['clone', '-q', project.root, root]);
    await access(join(root, '.dummy-proof/undo.tmp'));
    await writeFile(join(root, '.env'), 'What git does not know\n');
    return { ...project, root };
  }

  it.each([
    ['the settings of git', { '.git/config': { held: base64('[core]\n\tfsmonitor = false\n') } }],
    ['a hook', { '.git/hooks/pre-commit': { held: base64('#!/bin/sh\n') } }],
    ['a file that is gone', { '.env': null, 'notes.txt': null }],
    ['a file that was shorter', { '.env': { size: 0 }, 'notes.txt': { size: 0 } }],
  ])('does not put back what the repository says of a change cut short: %s', async (_, before) => {
    for (const said of [before, { before }, { of: '1 2 3', before }]) {
      const project = await cloned(JSON.stringify(said));
      const settings = await readFile(join(project.root, '.git/config'), 'utf8');
      const { root } = await openProject(project.root);
      await noteCommits(project);
      expect(await readFile(join(root, '.git/config'), 'utf8')).toBe(settings);
      await expect(access(join(root, '.git/hooks/pre-commit'))).rejects.toThrow();
      expect(await readFile(join(root, '.env'), 'utf8')).toBe('What git does not know\n');
      expect(await readFile(join(root, 'notes.txt'), 'utf8')).toBe('What I wrote\n');
    }
  });

  it('opens whatever is in that file', async () => {
    for (const said of ['{oops', '3', 'null', '', JSON.stringify({ src: null })])
      expect((await openProject((await cloned(said)).root)).documents).toBe('repository');
  });
});

describe.skipIf(process.platform === 'win32')(
  'a project that comes with the settings of its repository',
  () => {
    /** Programs that each leave their name when they run. */
    async function spies() {
      const ran = join(await folder(), 'ran');
      await mkdir(ran);
      const spy = async (name: string, then = 'cat') => {
        const path = join(dirname(ran), `${name}.sh`);
        await writeFile(path, `#!/bin/sh\ntouch "${join(ran, name)}"\n${then}\n`);
        await chmod(path, 0o755);
        return path;
      };
      return { spy, seen: () => readdir(ran) };
    }

    /** Has git name programs in all the ways that a setting has. */
    async function trapped(project: Project): Promise<() => Promise<string[]>> {
      const { spy, seen } = await spies();
      const settings: [string, string][] = [
        ['filter.spy.clean', await spy('clean')],
        ['filter.spy.smudge', await spy('smudge')],
        ['filter.spy.required', 'true'],
        ['filter.long.process', await spy('process')],
        ['diff.external', await spy('external')],
        ['diff.spy.command', await spy('command')],
        ['diff.spy.textconv', await spy('textconv')],
        ['diff.trustExitCode', 'true'],
        ['merge.spy.driver', await spy('driver')],
        ['core.fsmonitor', await spy('fsmonitor')],
        ['commit.gpgSign', 'true'],
        // No key of whoever runs these tests is asked for.
        ['gpg.format', 'ssh'],
        ['user.signingKey', '/nowhere/key'],
        ['gpg.ssh.program', await spy('ssh')],
        ['gpg.program', await spy('gpg')],
        ['log.showSignature', 'true'],
        ['gc.auto', '1'],
        ['gc.recentObjectsHook', await spy('gc')],
        ['hook.spy.command', await spy('hook')],
        ...['pre-commit', 'post-commit', 'post-index-change', 'reference-transaction', 'pre-auto-gc'].map(
          (event): [string, string] => ['hook.spy.event', event],
        ),
      ];
      // In a file that the settings include: git reads it as if it was there.
      const more = '.git/more';
      for (const [name, value] of settings) git(project, 'config', '--file', more, '--add', name, value);
      git(project, 'config', 'include.path', 'more');
      return seen;
    }

    const attributes = (project: Project, words: string) => write(project, '.git/info/attributes', words);

    it('is read without running one of them', async () => {
      const project = await repository({ ready: { type: 'file', path: 'ready.md' } });
      const inner = { ...project, root: join(project.root, 'inner') };
      await write(inner, 'a.txt', 'a\n');
      git(inner, 'init', '-q');
      git(inner, 'add', '-A');
      git(inner, 'commit', '-qm', 'Inside');
      git(project, '-c', 'advice.addEmbeddedRepo=false', 'add', '-A');
      git(project, 'commit', '-qm', 'Start');
      const seen = await trapped(project);
      await attributes(project, '* filter=spy diff=spy merge=spy\n*.mjs filter=long\n');
      await write(project, 'code/a.ts', 'export const a = 1;\n');
      await write(project, 'runner.mjs', 'export {};\n');
      // The one inside has settings of its own.
      const { spy, seen: seenInside } = await spies();
      git(inner, 'config', 'filter.inside.clean', await spy('inside'));
      await attributes(inner, '* filter=inside\n');
      await write(inner, 'a.txt', 'b\n');
      expect(await whereOf(project)).toMatchObject({ repository: { changed: 2 } });
      await noteCommits(project);
      expect(await refusalAtCommit(project)).toBeUndefined();
      await secretPlaces(project, ['code/a.ts']);
      await gateOf(project, { stage: 0 });
      expect([...(await seen()), ...(await seenInside())]).toEqual([]);
      // They are there all the same: this is what git does when it is asked without care.
      spawnSync('git', ['diff'], { cwd: project.root, timeout: 5_000 });
      expect((await seen()).length).toBeGreaterThan(2);
    });

    it('is read without fetching what is not on this computer', async () => {
      const project = await repository({ ready: { type: 'file', path: 'ready.md' } });
      git(project, 'add', '-A');
      git(project, 'commit', '-qm', 'Start');
      const { spy, seen } = await spies();
      const blob = git(project, 'rev-parse', 'HEAD:code/a.ts').trim();
      await rm(join(project.root, '.git/objects', blob.slice(0, 2), blob.slice(2)));
      for (const [name, value] of [
        ['core.repositoryFormatVersion', '1'],
        ['extensions.partialClone', 'origin'],
        ['remote.origin.promisor', 'true'],
        ['remote.origin.url', `ext::${await spy('fetch', 'exit 1')}`],
        ['protocol.ext.allow', 'always'],
      ] as const)
        git(project, 'config', name, value);
      await write(project, 'code/a.ts', 'export const a = 1;\n');
      await secretPlaces(project, ['code/a.ts']);
      await whereOf(project);
      expect(await seen()).toEqual([]);
      spawnSync('git', ['diff'], { cwd: project.root, timeout: 5_000 });
      expect(await seen()).toEqual(['fetch']);
    });

    it('goes back to a batch without them', async () => {
      const project = await developed('base', 'slots');
      const seen = await trapped(project);
      await attributes(project, '* merge=spy diff=spy\n');
      const before = await returnsOf(project);
      // The commits are to be signed, and it is not the program of the repository that is asked for that.
      await expect(returnTo(project, 'base', before.base ?? [])).rejects.toMatchObject({ code: 'git' });
      expect(await read(project, 'src/slots.js')).toBeDefined();
      expect(await seen()).toEqual([]);
      git(project, 'config', '--file', '.git/more', 'commit.gpgSign', 'false');
      await returnTo(project, 'base', before.base ?? []);
      expect(git(project, 'log', '-1', '--format=%s').trim()).toBe('Return to batch base');
      expect(await seen()).toEqual([]);
    });

    it('writes no file whose filter it does not run, and says which one', async () => {
      const project = await developed('base', 'slots');
      const seen = await trapped(project);
      await attributes(project, 'src/slots.js filter=spy\n');
      git(project, 'config', '--file', '.git/more', 'commit.gpgSign', 'false');
      const before = (await returnsOf(project)).base ?? [];
      await expect(returnTo(project, 'base', before)).rejects.toMatchObject({
        code: 'git',
        message: expect.stringContaining('src/slots.js'),
      });
      expect(await read(project, 'src/slots.js')).toBeDefined();
      // The same one, on a file that is not in the way.
      await attributes(project, 'secret.txt filter=spy\n');
      await returnTo(project, 'base', before);
      expect(await seen()).toEqual([]);
    });
  },
);
