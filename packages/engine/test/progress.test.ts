import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readProgress } from '@dummy-proof/engine';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let project: string;
beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), 'project-'));
});
afterEach(() => rm(project, { recursive: true, force: true }));

const state = async (text: string) => {
  await mkdir(join(project, '.dummy-proof'), { recursive: true });
  await writeFile(join(project, '.dummy-proof/state.json'), text);
};

it('reads the stage and the batch of a project', async () => {
  await state('{ "schema": 1, "stage": 4, "batch": { "position": 3, "count": 7 } }');
  expect(await readProgress(project)).toEqual({ stage: 4, batch: { position: 3, count: 7 } });
  await state('{ "schema": 1, "stage": 6 }');
  expect(await readProgress(project)).toEqual({ stage: 6 });
});

it('puts a folder that has no state yet at the kickoff', async () => {
  expect(await readProgress(project)).toEqual({ stage: 0 });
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
  '{ "schema": 2, "stage": 4 }',
  '{ "schema": 1, "stage": 8 }',
  '{ "schema": 1, "stage": -1 }',
  '{ "schema": 1, "stage": 1.5 }',
  '{ "schema": 1, "stage": "4" }',
  '{ "schema": 1, "stage": 4, "batch": { "position": 8, "count": 7 } }',
  '{ "schema": 1, "stage": 4, "batch": 3 }',
])('gives nothing for a state it cannot trust: %s', async (text) => {
  await state(text);
  expect(await readProgress(project)).toBeUndefined();
});

it('gives nothing for a state no project could need', async () => {
  await state(`{ "schema": 1, "stage": 4 }${' '.repeat(1024 * 1024)}`);
  expect(await readProgress(project)).toBeUndefined();
});

// Windows has no pipe in its folders, and asks for a privilege to make a link.
describe.skipIf(process.platform === 'win32')('a state that is not a plain file of the project', () => {
  let outside: string;
  beforeEach(async () => {
    outside = await mkdtemp(join(tmpdir(), 'outside-'));
    await writeFile(join(outside, 'state.json'), '{ "schema": 1, "stage": 6 }');
  });
  afterEach(() => rm(outside, { recursive: true, force: true }));

  it('is not followed out of the project', async () => {
    await symlink(outside, join(project, '.dummy-proof'));
    expect(await readProgress(project)).toBeUndefined();
    await rm(join(project, '.dummy-proof'));
    await mkdir(join(project, '.dummy-proof'));
    await symlink(join(outside, 'state.json'), join(project, '.dummy-proof/state.json'));
    expect(await readProgress(project)).toBeUndefined();
  });

  it('is followed inside the project, and the project can be a link itself', async () => {
    await writeFile(join(project, 'kept.json'), '{ "schema": 1, "stage": 5 }');
    await mkdir(join(project, '.dummy-proof'));
    await symlink('../kept.json', join(project, '.dummy-proof/state.json'));
    expect(await readProgress(project)).toEqual({ stage: 5 });
    await symlink(project, join(outside, 'link'));
    expect(await readProgress(join(outside, 'link'))).toEqual({ stage: 5 });
  });

  it('is not waited for when it is a pipe nobody writes to', async () => {
    await mkdir(join(project, '.dummy-proof'));
    execFileSync('mkfifo', [join(project, '.dummy-proof/state.json')]);
    expect(await readProgress(project)).toBeUndefined();
  });
});
