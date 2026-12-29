// A system that tells nothing of what is written as somebody starts to look, as macOS does now and then.
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProject, note, openProject } from '@dummy-proof/engine';
import { expect, it, onTestFinished, vi } from 'vitest';
import { Workspaces } from '../electron/workspaces.ts';
import { patience } from './patience.ts';

/** What the system would say, by the folder that is looked at. */
const said = vi.hoisted(() => new Map<string, (event: string, name: string) => void>());
vi.mock('node:fs', async (original) => ({
  ...(await original<typeof import('node:fs')>()),
  watch: (at: string, _options: unknown, say: (event: string, name: string) => void) => {
    said.set(at, say);
    return Object.assign(new EventEmitter(), { close: () => {} });
  },
}));

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));

it('reads a project once more after it starts to follow it, unless it was left', async () => {
  const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'watching-')));
  onTestFinished(() => rmSync(work, { recursive: true, force: true, maxRetries: 10 }));
  const [kept, left] = [join(work, 'clinic'), join(work, 'stock')];
  const expects = { type: 'file' as const, path: 'docs/history.md' };
  const checklist = [{ id: 'brief', label: 'The brief', expects }];
  const changed = vi.fn<(path: string) => void>();
  const workspaces = new Workspaces(join(work, 'agreements.json'), { core, packs: work }, changed);
  for (const path of [left, kept]) {
    mkdirSync(path);
    await createProject(path, { documents: 'repository', checklist });
  }
  for (const path of [left, kept]) await workspaces.checklist(path);
  workspaces.leave(left);
  // A slow computer can have read it before it was left.
  changed.mockClear();
  await vi.waitFor(() => expect(changed).toHaveBeenCalled(), { timeout: 10_000 * patience, interval: 50 });
  expect(changed.mock.calls).toEqual([[kept]]);
  workspaces.leave(kept);
});

it('is not woken by the output of a proof that runs, whatever the system says of its folders', async () => {
  const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'watching-')));
  onTestFinished(() => rmSync(work, { recursive: true, force: true, maxRetries: 10 }));
  const root = join(work, 'clinic');
  mkdirSync(root);
  const expects = { type: 'file' as const, path: 'docs/history.md' };
  await createProject(root, {
    documents: 'repository',
    checklist: [{ id: 'brief', label: 'The brief', expects }],
  });
  const changed = vi.fn<(path: string) => void>();
  const workspaces = new Workspaces(join(work, 'agreements.json'), { core, packs: work }, changed);
  onTestFinished(() => workspaces.leave(root));
  await workspaces.checklist(root);
  // Past the look that the app takes by itself.
  await vi.waitFor(() => expect(changed).toHaveBeenCalled(), { timeout: 10_000 * patience, interval: 50 });
  await new Promise((done) => setTimeout(done, 300));
  changed.mockClear();
  const say = (event: string, ...names: string[]) =>
    said.get(join(root, '.dummy-proof'))?.(event, join(...names));
  // Windows says of the two folders above that they have changed.
  say('rename', 'proofs', 'raw', 'output.txt');
  say('change', 'proofs');
  say('change', 'proofs', 'raw');
  await new Promise((done) => setTimeout(done, 300));
  expect(changed).not.toHaveBeenCalled();
  say('rename', 'proofs', 'brief.json');
  await vi.waitFor(() => expect(changed).toHaveBeenCalledWith(root), { timeout: 10_000 * patience });
});

it('leads the agent that has just come, when the app was still reading that it had not', async () => {
  const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'watching-')));
  onTestFinished(() => rmSync(work, { recursive: true, force: true, maxRetries: 10 }));
  const root = join(work, 'clinic');
  mkdirSync(root);
  const expects = { type: 'file' as const, path: 'docs/history.md' };
  await createProject(root, {
    documents: 'repository',
    checklist: [{ id: 'brief', label: 'The brief', expects }],
  });
  const changed = vi.fn<(path: string) => void>();
  const workspaces = new Workspaces(join(work, 'agreements.json'), { core, packs: work }, changed);
  onTestFinished(() => workspaces.leave(root));
  const say = vi.fn<(path: string, message: unknown) => boolean>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  await workspaces.starting(root);
  // The parts of it that nobody else calls: the system says nothing by itself here.
  const inside = workspaces as unknown as {
    lead(path: string): Promise<void>;
    speak(path: string): void;
    inOrder(path: string, act: () => Promise<void>): Promise<void>;
    doing(path: string, turn: unknown): string;
  };
  // Past the look that the app takes by itself: nothing else would make up for what is lost.
  await workspaces.checklist(root);
  await vi.waitFor(() => expect(changed).toHaveBeenCalled(), { timeout: 10_000 * patience, interval: 50 });
  await new Promise((done) => setTimeout(done, 300));
  await inside.lead(root);
  expect(say).not.toHaveBeenCalled();
  await note(await openProject(root), 'SessionStart', { source: 'startup' });
  // A change is seen while the app has read the state of before. The one of the agent comes before it is done with that.
  const doing = vi.spyOn(inside, 'doing').mockReturnValue('starting');
  inside.speak(root);
  inside.inOrder(root, async () => doing.mockRestore());
  inside.speak(root);
  await vi.waitFor(() => expect(say).toHaveBeenCalled(), { timeout: 3_000 * patience });
  await new Promise((done) => setTimeout(done, 300));
  expect(say.mock.calls.map(([, message]) => message)).toEqual([{ skill: 'kickoff' }]);
});
