import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  gateOf,
  noteCommits,
  openProject,
  type Project,
  refusalAtCommit,
  repositoryOf,
  secretPlaces,
  whereOf,
} from '@dummy-proof/engine';
import { returnsOf, returnTo } from '@dummy-proof/engine/person';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { developed, read, write } from './helpers/developed.ts';
import { folder, put, start } from './helpers/project.ts';
import { git, repository } from './helpers/repository.ts';
import { spies } from './helpers/spies.ts';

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

  it('does not take the number of a folder for the folder', async () => {
    const project = await cloned('{}');
    const { ino } = await stat(join(project.root, '.dummy-proof'), { bigint: true });
    for (const of of [`${ino}`, `${ino} 0`]) {
      await put(project, 'undo.tmp', JSON.stringify({ of, before: { 'notes.txt': null } }));
      await openProject(project.root);
      await noteCommits(project);
      expect(await readFile(join(project.root, 'notes.txt'), 'utf8')).toBe('What I wrote\n');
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

    /** Written again as it is: git only knows that nothing has changed once it has read it, through its filter. */
    const again = async (project: Project, path: string) =>
      write(project, path, (await read(project, path)) ?? '');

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

    it('is no repository when git would work in another folder', async () => {
      const project = await repository({ ready: { type: 'file', path: 'ready.md' } });
      git(project, 'add', '-A');
      git(project, 'commit', '-qm', 'Start');
      const documents = await folder();
      await writeFile(join(documents, 'letter.txt'), 'Dear\n');
      git(project, 'config', 'core.worktree', documents);
      expect(await repositoryOf(project)).toBe('none');
      expect(await whereOf(project)).not.toHaveProperty('repository');
      expect(await readdir(documents)).toEqual(['letter.txt']);
      git(project, 'config', 'core.worktree', project.root);
      expect(await repositoryOf(project)).toBe('own');
    });

    it('is no repository when it leads to the one of another project', async () => {
      const theirs = await repository({ ready: { type: 'file', path: 'ready.md' } });
      git(theirs, 'add', '-A');
      git(theirs, 'commit', '-qm', 'Theirs');
      const project = await start();
      await writeFile(join(project.root, '.git'), `gitdir: ${join(theirs.root, '.git')}\n`);
      expect(await repositoryOf(project)).toBe('none');
      await rm(join(project.root, '.git'));
      await symlink(join(theirs.root, '.git'), join(project.root, '.git'));
      expect(await repositoryOf(project)).toBe('none');
      // A linked tree, and what git keeps in a place that the person chose.
      const linked = join(await folder(), 'linked');
      git(theirs, 'worktree', 'add', '-q', linked);
      expect(await repositoryOf({ root: linked })).toBe('own');
      const apart = await folder();
      execFileSync('git', ['init', '-q', '--separate-git-dir', join(await folder(), 'apart.git'), apart]);
      expect(await repositoryOf({ root: apart })).toBe('own');
    });

    it('is no repository when the folder itself is what git keeps', async () => {
      const project = await start();
      git(project, 'init', '-q', '--bare');
      git(project, 'config', 'core.bare', 'false');
      git(project, 'config', 'core.worktree', project.root);
      expect(git(project, 'rev-parse', '--is-inside-work-tree').trim()).toBe('true');
      expect(await repositoryOf(project)).toBe('none');
    });

    it('is read whatever the name of a program', async () => {
      const project = await repository({ ready: { type: 'file', path: 'ready.md' } });
      git(project, 'add', '-A');
      git(project, 'commit', '-qm', 'Start');
      const { spy, seen } = await spies();
      git(project, 'config', 'filter.a=b.clean', await spy('named'));
      await attributes(project, '* filter=a=b\n');
      await again(project, 'code/a.ts');
      expect(await whereOf(project)).toMatchObject({ repository: { changed: 0 } });
      expect(await seen()).toEqual([]);
      git(project, 'hash-object', 'code/a.ts');
      expect(await seen()).toEqual(['named']);
    });

    it('does nothing beside what it is asked', async () => {
      const project = await developed('base', 'slots');
      const seen = await trapped(project);
      git(project, 'config', '--file', '.git/more', 'commit.gpgSign', 'false');
      for (const [name, value] of [
        ['gc.autoDetach', 'false'],
        ['maintenance.strategy', 'gc'],
        ['maintenance.auto', 'true'],
      ] as const)
        git(project, 'config', name, value);
      // Git counts what is in this folder to know when it is time to put things in order.
      let made = 0;
      for (let i = 0; made < 3; i += 1) {
        const blob = createHash('sha1')
          .update(`blob ${String(i).length}\0${i}`)
          .digest('hex');
        if (!blob.startsWith('17')) continue;
        execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: project.root, input: String(i) });
        made += 1;
      }
      const packs = () => readdir(join(project.root, '.git/objects/pack'));
      await returnTo(project, 'base', (await returnsOf(project)).base ?? []);
      expect(await packs()).toEqual([]);
      expect(await seen()).toEqual([]);
      git(project, 'maintenance', 'run', '--auto', '--quiet');
      expect(await packs()).not.toEqual([]);
    });

    describe('beside the settings of the person', () => {
      afterEach(() => vi.unstubAllEnvs());

      /** A home with settings of git, where there is what the tests need. */
      async function home(...settings: [string, string][]): Promise<void> {
        const path = await folder();
        vi.stubEnv('HOME', path);
        vi.stubEnv('XDG_CONFIG_HOME', path);
        for (const [name, value] of [
          ['user.name', 'A'],
          ['user.email', 'a@example.com'],
          ...settings,
        ] as const)
          execFileSync('git', ['config', '--file', join(path, '.gitconfig'), name, value]);
      }

      it('writes with a filter that is theirs, whatever the repository says of it', async () => {
        const project = await developed('base', 'slots');
        const { spy, seen } = await spies();
        const theirs = await spy('theirs');
        await home(
          ['filter.kept.clean', theirs],
          ['filter.kept.smudge', theirs],
          ['filter.kept.required', 'true'],
        );
        // One says the same as they do, and the other one does not.
        git(project, 'config', 'filter.kept.clean', theirs);
        git(project, 'config', 'filter.kept.smudge', await spy('its'));
        await attributes(project, 'src/slots.js filter=kept\n');
        await again(project, 'src/slots.js');
        await returnTo(project, 'base', (await returnsOf(project)).base ?? []);
        expect(git(project, 'log', '-1', '--format=%s').trim()).toBe('Return to batch base');
        expect(await seen()).toEqual(['theirs']);
      });

      it('gives their program for large files none that the repository names', async () => {
        const project = await repository({ ready: { type: 'file', path: 'ready.md' } });
        git(project, 'add', '-A');
        git(project, 'commit', '-qm', 'Start');
        const { spy, seen } = await spies();
        // It does what the real one does: it asks git which programs to run.
        const large = await spy(
          'large',
          'for one in extension.spy.clean customtransfer.spy.path standalonetransferagent; do\n' +
            '  one=$(git config "lfs.$one"); [ -z "$one" ] || "$one" < /dev/null\ndone\ncat',
        );
        // Under a name of ours: the system can have one for `lfs`, that goes first.
        await home(['filter.large.clean', large]);
        git(project, 'config', 'lfs.extension.spy.clean', await spy('extension'));
        git(project, 'config', 'lfs.customtransfer.spy.path', await spy('transfer'));
        git(project, 'config', 'lfs.standalonetransferagent', await spy('agent'));
        await attributes(project, '* filter=large\n');
        await again(project, 'code/a.ts');
        await whereOf(project);
        expect(await seen()).toEqual(['large']);
        git(project, 'hash-object', 'code/a.ts');
        expect((await seen()).sort()).toEqual(['agent', 'extension', 'large', 'transfer']);
      });
    });
  },
);
