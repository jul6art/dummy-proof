import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isUnheld, readProgress } from '@dummy-proof/engine';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { put, start } from './helpers/project.ts';

let project: string;
beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), 'project-'));
});
afterEach(() => rm(project, { recursive: true, force: true, maxRetries: 10 }));

const state = async (text: string) => {
  await mkdir(join(project, '.dummy-proof'), { recursive: true });
  await writeFile(join(project, '.dummy-proof/state.json'), text);
};
const at = (stage: unknown, more: object = {}) =>
  JSON.stringify({ schema: 1, stage, status: 'open', batches: [], ...more });
const batches = Array.from({ length: 7 }, (_, i) => ({ id: `b${i + 1}`, status: i < 3 ? 'done' : 'todo' }));

it('reads the stage and the batch of a project', async () => {
  await state(at(4, { batch: 'b3', batches }));
  expect(await readProgress(project)).toEqual({ stage: 4, batch: { position: 3, count: 7 } });
  await state(at(6));
  expect(await readProgress(project)).toEqual({ stage: 6 });
  await state(at(6, { batch: 'b3', batches }));
  expect(await readProgress(project)).toEqual({ stage: 6 });
  await state(at(7, { batch: 'b3', batches }));
  expect(await readProgress(project)).toEqual({ stage: 7 });
  await state(at(7, { batches, status: 'signed' }));
  expect(await readProgress(project)).toEqual({ stage: 7, isDelivered: true });
  await state(at(4, { batches }));
  expect(await readProgress(project)).toEqual({ stage: 4 });
});

it('knows an agent that the app started, and that no hook has said anything of', async () => {
  const opened = await start();
  const said = async (...events: string[]) => {
    const lines = events.map((event) => JSON.stringify({ at: new Date().toISOString(), event }));
    await put(opened, 'journal.jsonl', lines.map((line) => `${line}\n`).join(''));
    return isUnheld(opened);
  };
  // By hand, nobody can tell.
  expect(await said()).toBe(false);
  expect(await said('session/server')).toBe(false);
  expect(await said('session/start', 'session/server')).toBe(true);
  expect(await said('session/start', 'session/SessionStart')).toBe(false);
  expect(await said('session/start', 'session/SessionStart', 'session/start')).toBe(true);
});

it('puts a folder that has no state yet at the kickoff', async () => {
  expect(await readProgress(project)).toEqual({ stage: 0, isNew: true });
});

it('gives nothing for a folder that is gone, or that is a file', async () => {
  expect(await readProgress(join(project, 'gone'))).toBeUndefined();
  await writeFile(join(project, 'file'), '');
  expect(await readProgress(join(project, 'file'))).toBeUndefined();
});

it.each([
  '',
  '{ "schema": 1, "sta',
  'null',
  '[]',
  '{ "stage": 4 }',
  at(4, { schema: 2 }),
  at(4, { schema: undefined }),
  at(8),
  at(-1),
  at(1.5),
  at('4'),
  at(4, { status: 'almost' }),
  at(4, { batches: undefined }),
  at(4, { batches: [{ id: 'b1', status: 'almost' }] }),
  at(4, { batches: [{ id: '../b1', status: 'todo' }] }),
  at(4, { batches: [batches[0], batches[0]] }),
  at(4, { batches, batch: 'b8' }),
])('gives nothing for a state it cannot trust: %s', async (text) => {
  await state(text);
  expect(await readProgress(project)).toBeUndefined();
});

it('gives nothing for a state no project could need', async () => {
  await state(at(4) + ' '.repeat(1024 * 1024));
  expect(await readProgress(project)).toBeUndefined();
});

describe('a state that is not a plain file of the project', () => {
  let outside: string;
  beforeEach(async () => {
    outside = await mkdtemp(join(tmpdir(), 'outside-'));
    await writeFile(join(outside, 'state.json'), at(6));
  });
  afterEach(() => rm(outside, { recursive: true, force: true, maxRetries: 10 }));

  it('is not followed out of the project', async () => {
    await symlink(outside, join(project, '.dummy-proof'));
    expect(await readProgress(project)).toBeUndefined();
    await rm(join(project, '.dummy-proof'));
    await mkdir(join(project, '.dummy-proof'));
    await symlink(join(outside, 'state.json'), join(project, '.dummy-proof/state.json'));
    expect(await readProgress(project)).toBeUndefined();
  });

  it('is not followed inside the project either, but the project can be a link itself', async () => {
    await writeFile(join(project, 'kept.json'), at(5));
    await mkdir(join(project, '.dummy-proof'));
    await symlink('../kept.json', join(project, '.dummy-proof/state.json'));
    expect(await readProgress(project)).toBeUndefined();
    await rm(join(project, '.dummy-proof/state.json'));
    await writeFile(join(project, '.dummy-proof/state.json'), at(5));
    await symlink(project, join(outside, 'link'));
    expect(await readProgress(join(outside, 'link'))).toEqual({ stage: 5 });
  });

  // Windows has no pipe in its folders.
  it.skipIf(process.platform === 'win32')(
    'is not waited for when it is a pipe nobody writes to',
    async () => {
      await mkdir(join(project, '.dummy-proof'));
      execFileSync('mkfifo', [join(project, '.dummy-proof/state.json')]);
      expect(await readProgress(project)).toBeUndefined();
    },
  );
});
