// What follows a change of a project: its views, and what the app does by itself, read the same gate.
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createProject, hasChanged, noteStrays, prove, useKeys } from '@dummy-proof/engine';
import { expect, it, onTestFinished, vi } from 'vitest';
import { Workspaces } from '../electron/workspaces.ts';
import { installation } from './installation.ts';
import { patience } from './patience.ts';

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));

it.skipIf(process.platform === 'win32')(
  'reads a project once for a change, whatever shows it, and tells of the next one when it is done',
  async () => {
    const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'glance-')));
    onTestFinished(() => rmSync(work, { recursive: true, force: true, maxRetries: 10 }));
    // A git as slow as the one of a busy computer, that says when it lists the files.
    const [bin, seen, root] = ['bin', 'seen', 'clinic'].map((name) => join(work, name)) as [
      string,
      string,
      string,
    ];
    for (const folder of [bin, root]) mkdirSync(folder);
    execFileSync('git', ['init', '-q'], { cwd: root });
    const lists = `case "$*" in *--cached*) echo x >> "${seen}"; sleep 0.4;; esac`;
    writeFileSync(join(bin, 'git'), `#!/bin/sh\n${lists}\nPATH="$REAL" exec git "$@"\n`);
    chmodSync(join(bin, 'git'), 0o755);
    writeFileSync(seen, '');
    vi.stubEnv('REAL', process.env.PATH ?? '');
    vi.stubEnv('PATH', `${bin}${delimiter}${process.env.PATH}`);
    const count = () => readFileSync(seen, 'utf8').length / 2;

    const checklist = [{ id: 'brief', label: 'The brief', expects: { type: 'file' as const, path: 'a.md' } }];
    await createProject(root, { documents: 'repository', checklist });
    const told: number[] = [];
    const views: Promise<unknown>[] = [];
    const workspaces: Workspaces = new Workspaces(
      join(work, 'agreements.json'),
      { core, packs: work },
      () => {
        told.push(performance.now());
        // What its page asks at once.
        views.push(workspaces.asked(root), workspaces.waiting(root), workspaces.checklist(root));
      },
    );
    await workspaces.checklist(root);
    // It looks once more by itself after it has started.
    await vi.waitFor(() => expect(told).toHaveLength(1), { timeout: 5_000 * patience, interval: 20 });
    await pause(1_000);
    await Promise.all(views);

    writeFileSync(seen, '');
    told.length = 0;
    // An agent at work writes all the time.
    for (let i = 0; i < 12; i++) {
      writeFileSync(join(root, '.dummy-proof/turn.json'), '{}');
      await pause(100);
    }
    await vi.waitFor(() => expect(told.length).toBeGreaterThan(1), {
      timeout: 5_000 * patience,
      interval: 20,
    });
    await pause(1_000);
    await Promise.all(views);
    expect(count()).toBeGreaterThan(0);
    // Three views ask at once. One that comes late, on a slow machine, reads for itself.
    expect(count()).toBeLessThanOrEqual(told.length * 2);
    for (const [i, at] of told.slice(1).entries()) expect(at - (told[i] ?? 0)).toBeGreaterThan(400);
    workspaces.leave(root);
  },
);

it('says where a project is at this instant, whatever has just read it', async () => {
  const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'glance-')));
  onTestFinished(() => rmSync(work, { recursive: true, force: true, maxRetries: 10 }));
  const root = join(work, 'clinic');
  mkdirSync(root);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
  const commit = (subject: string) =>
    git(
      '-c',
      'user.name=A',
      '-c',
      'user.email=a@example.com',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      subject,
    );
  git('init', '-q');
  const checklist = [{ id: 'brief', label: 'The brief', expects: { type: 'file' as const, path: 'a.md' } }];
  await createProject(root, { documents: 'repository', checklist });
  commit('The first one');
  const workspaces = new Workspaces(join(work, 'agreements.json'), { core, packs: work }, () => {});
  onTestFinished(() => workspaces.leave(root));

  // In another terminal, that tells the app nothing.
  for (const subject of ['The second one', 'The third one']) {
    await Promise.all([workspaces.checklist(root), workspaces.asked(root), workspaces.where(root)]);
    commit(subject);
    expect((await workspaces.where(root))?.repository?.commit?.subject).toBe(subject);
  }
});

it('signs by a reading of its own, whatever has just read the project', async () => {
  const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'glance-')));
  onTestFinished(() => rmSync(work, { recursive: true, force: true, maxRetries: 10 }));
  useKeys(installation());
  onTestFinished(() => useKeys(undefined));
  const root = join(work, 'clinic');
  mkdirSync(root);
  execFileSync('git', ['init', '-q'], { cwd: root });
  const [brief, stray] = [join(root, 'docs/history.md'), join(root, 'early.js')];
  const expects = { type: 'file' as const, path: 'docs/history.md' };
  const checklist = [{ id: 'brief', label: 'The brief', expects }];
  const project = await createProject(root, { documents: 'repository', checklist });
  await noteStrays(project);
  writeFileSync(brief, 'A clinic');
  await prove(project, { stage: 0 }, 'brief');
  const workspaces = new Workspaces(join(work, 'agreements.json'), { core, packs: work }, () => {});
  onTestFinished(() => workspaces.leave(root));
  const shown = await workspaces.checklist(root);
  expect(shown?.open).toBe(true);
  // It reads the gate by itself first.
  await pause(2_000 * patience);

  // Closed for an instant, by a file that is gone since. The brief is gone as well, and nothing has said so.
  writeFileSync(stray, '');
  hasChanged(root);
  expect(await workspaces.checklist(root)).toMatchObject({ open: false, strays: ['early.js'] });
  rmSync(stray);
  rmSync(brief);
  expect(await workspaces.sign(root, shown?.print ?? '')).toBe('changed');
});
