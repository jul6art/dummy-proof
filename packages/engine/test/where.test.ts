import { readdirSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  ask,
  note,
  noteStrays,
  type Project,
  prove,
  readState,
  refusalToStop,
  runningOf,
  type State,
  turnOf,
  whereOf,
} from '@dummy-proof/engine';
import { waive } from '@dummy-proof/engine/person';
import { describe, expect, it, vi } from 'vitest';
import { put, start, text } from './helpers/project.ts';
import { git, repository, script } from './helpers/repository.ts';

const stage = { stage: 0 };
const question = { text: 'Without an account?', options: ['Yes', 'No'], recommended: 'Yes', why: 'Simpler' };
/** A project further on. A stage it comes to has the checklist of the first one. */
async function goTo(project: Project, change: Partial<State>): Promise<void> {
  if (change.stage) await put(project, `stages/${change.stage}.yaml`, await text(project, 'stages/0.yaml'));
  await put(project, 'state.json', JSON.stringify({ ...(await readState(project)), ...change }));
}
const commit = (project: Project, subject: string) =>
  git(project, '-c', 'user.name=A', '-c', 'user.email=a@example.com', 'commit', '-q', '-am', subject);

describe('the status of a project', () => {
  it('is at work, in a turn of its agent', async () => {
    const project = await start();
    await note(project, 'start');
    await note(project, 'UserPromptSubmit');
    // Asked while it goes on with the rest.
    await ask(project, [question]);
    expect(await whereOf(project)).toMatchObject({ status: 'working', stage: 0, pending: [{ question }] });
    // Its agent is gone, and has not said so.
    expect(await whereOf(project, { hasAgent: false })).toMatchObject({ status: 'waiting', for: 'answer' });
  });

  it('waits for the person, says for what, and since when', async () => {
    const project = await start();
    const seen = async () => {
      const { status, for: why, since } = await whereOf(project);
      return { status, why, since };
    };
    expect(await seen()).toEqual({ status: 'waiting', why: 'agent' });
    await note(project, 'start');
    await note(project, 'UserPromptSubmit');
    await note(project, 'PermissionRequest');
    const asked = await turnOf(project);
    expect(await seen()).toEqual({ status: 'waiting', why: 'permission', since: asked?.at });
    await note(project, 'PostToolBatch');
    expect(await seen()).toMatchObject({ status: 'working' });
    await note(project, 'Stop');
    expect(await seen()).toEqual({ status: 'waiting', why: 'message', since: (await turnOf(project))?.at });
    await ask(project, [question]);
    const [first] = (await whereOf(project)).pending;
    await new Promise((done) => setTimeout(done, 5));
    await ask(project, [question]);
    expect(await seen()).toEqual({
      status: 'waiting',
      why: 'answer',
      since: first && 'at' in first ? first.at : 'never',
    });
  });

  it('waits for the signature of an open gate, and not while batches are left', async () => {
    const project = await start();
    for (const id of ['one', 'two']) await prove(project, stage, id);
    expect(await whereOf(project)).toMatchObject({ status: 'waiting', for: 'signature', isToSign: true });
    await goTo(project, { stage: 4, batches: [{ id: '0001-base', status: 'todo' }] });
    for (const id of ['one', 'two']) await prove(project, { stage: 4 }, id);
    expect(await whereOf(project)).toMatchObject({ for: 'batch', isToSign: false });
    // The person started a range: the next one starts by itself.
    await goTo(project, { next: ['0001-base'] });
    expect(await whereOf(project)).toMatchObject({ for: 'agent' });
    await goTo(project, { next: [], batches: [{ id: '0001-base', status: 'done' }] });
    expect(await whereOf(project)).toMatchObject({ for: 'signature', isToSign: true });
  });

  it('is blocked, by the boxes the agent could not fill', async () => {
    const project = await start();
    for (let i = 0; i < 4; i++) await refusalToStop(project);
    const { blocked } = await readState(project);
    expect(await whereOf(project)).toMatchObject({ status: 'blocked', since: blocked });
    await ask(project, [question]);
    expect(await whereOf(project)).toMatchObject({ status: 'waiting', for: 'answer' });
  });

  it('knows that it answers a question, from its first word to the end of the turn', async () => {
    const project = await start();
    const isQuestion = async (event: string, about = {}) => {
      await note(project, event, about);
      return (await turnOf(project))?.isQuestion;
    };
    await note(project, 'start');
    expect(await isQuestion('UserPromptSubmit', { asks: true })).toBe(true);
    expect(await isQuestion('PermissionRequest')).toBe(true);
    expect(await isQuestion('PostToolBatch')).toBe(true);
    expect(await isQuestion('Stop')).toBe(false);
  });

  it('is over, once its last stage is signed', async () => {
    const project = await start();
    await goTo(project, { stage: 7, status: 'signed' });
    const { status, since } = await whereOf(project);
    expect({ status, since }).toEqual({ status: 'done' });
  });
});

describe('what is read again each time', () => {
  it('has the last commit, what is not committed, and what is not pushed', async () => {
    const project = await repository({ one: { type: 'file', path: 'ready.md' } });
    const seen = async () => (await whereOf(project)).repository;
    // Nothing is committed yet.
    expect(await seen()).toEqual({ changed: 4 });
    git(project, 'add', '-A');
    commit(project, 'The first one');
    expect(await seen()).toMatchObject({ commit: { subject: 'The first one' }, changed: 0 });
    // By another program, in another terminal.
    await writeFile(join(project.root, 'code/a.ts'), 'export default 1;\n');
    git(project, 'mv', 'ready.md', 'done.md');
    // Windows has no file with an end of a line in its name.
    const added = process.platform === 'win32' ? 'new file.ts' : 'new\nfile.ts';
    await writeFile(join(project.root, added), '');
    await note(project, 'server');
    expect(await seen()).toMatchObject({ commit: { subject: 'The first one' }, changed: 3 });
    commit(project, 'The "second" one\u0007');
    // Its old name comes after, and is no other line.
    git(project, 'mv', 'done.md', '1 end.md');
    commit(project, 'It moves');
    git(project, 'mv', '1 end.md', 'ready.md');
    expect((await seen())?.changed).toBe(2);
    git(project, 'reset', '-q', '--hard', 'HEAD~1');
    const { commit: last, ahead } = (await seen()) ?? {};
    expect(last).toEqual({
      id: git(project, 'log', '-1', '--format=%h').trim(),
      at: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
      subject: 'The "second" one\u0007',
    });
    expect(ahead).toBeUndefined();
    git(project, 'branch', 'elsewhere', 'HEAD~1');
    git(project, 'branch', '-q', '--set-upstream-to=elsewhere');
    expect((await seen())?.ahead).toBe(1);
  });

  it('goes without git', async () => {
    const project = await start();
    expect((await whereOf(project)).repository).toBeUndefined();
  });

  it('has the proof that runs, for as long as it does', async () => {
    const wait = script('setTimeout(() => {}, 600)');
    const project = await repository({ slow: { type: 'command', command: wait, prints: 'never' } });
    expect(await runningOf(project)).toBeUndefined();
    const proving = prove(project, stage, 'slow');
    await vi.waitFor(async () => expect(await runningOf(project)).toBeDefined());
    const { status, running } = await whereOf(project);
    expect(status).toBe('working');
    expect(running).toEqual({ place: stage, box: 'slow', at: expect.stringMatching(/^\d{4}-.*Z$/) });
    await proving;
    expect(await runningOf(project)).toBeUndefined();
    expect((await whereOf(project)).running).toBeUndefined();
  });

  it('has the boxes that fail, the ones let go, and the files out of the list', async () => {
    const project = await repository({
      gone: { type: 'file', path: 'gone.md' },
      left: { type: 'file', path: 'gone.md' },
    });
    await noteStrays(project);
    await prove(project, stage, 'gone');
    await waive(project, stage, 'left', 'It is a small tool');
    await writeFile(join(project.root, 'code/a.ts'), 'export default 1;\n');
    await noteStrays(project);
    const { boxes, strays } = await whereOf(project);
    expect(boxes).toMatchObject([
      { id: 'gone', status: 'empty', last: { reason: 'no-file' } },
      { id: 'left', status: 'waived', waiver: { reason: 'It is a small tool' } },
    ]);
    expect(strays).toEqual(['code/a.ts']);
  });

  it('writes nothing', async () => {
    const project = await repository({ one: { type: 'file', path: 'ready.md' } });
    git(project, 'add', '-A');
    commit(project, 'All');
    await mkdir(join(project.root, 'more'));
    const all = () => git(project, 'ls-files', '-s').length + allOf(project.root);
    const before = all();
    await whereOf(project);
    expect(all()).toBe(before);
  });
});

/** Every file of a folder with its content and its dates, `.git` included. */
function allOf(root: string): string {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .map((one) => {
      const path = join(one.parentPath, one.name);
      const { mtimeMs, size } = statSync(path);
      return `${path} ${mtimeMs} ${size}`;
    })
    .sort()
    .join('\n');
}
