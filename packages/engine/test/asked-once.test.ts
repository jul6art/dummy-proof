// Starting git takes most of the time of a reading: on Windows, a gate of ten boxes took several seconds.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gateOf, hasChanged, inSharedReading, type Project, prove, whereOf } from '@dummy-proof/engine';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { file, folder } from './helpers/project.ts';
import { git, repository, script } from './helpers/repository.ts';

const stage = { stage: 0 };
const ids = ['one', 'two', 'three', 'four'];
const runs = { type: 'command', command: script('console.log("ok")'), prints: 'ok' } as const;
let trace: string;

beforeEach(async () => {
  const home = await folder();
  trace = join(home, 'trace');
  // Git writes there what it is started for, whoever starts it.
  await writeFile(join(home, '.gitconfig'), `[trace2]\n\teventTarget = "${trace.replaceAll('\\', '/')}"\n`);
  vi.stubEnv('HOME', home);
});

/** What git is started for meanwhile, without its options. */
async function askedBy(act: () => Promise<unknown>): Promise<string[]> {
  await writeFile(trace, '');
  await act();
  const lines = (await readFile(trace, 'utf8')).trim().split('\n').filter(Boolean);
  return lines
    .map((line) => JSON.parse(line) as { event: string; argv?: string[] })
    .flatMap(({ event, argv = [] }) => (event === 'start' ? [argv.slice(1).join(' ')] : []))
    .map((line) => line.replace(/^(-c \S+ )+/, ''));
}

async function proven(): Promise<Project> {
  const project = await repository(Object.fromEntries(ids.map((id) => [id, runs])));
  git(project, 'add', '-A');
  git(project, '-c', 'user.name=A', '-c', 'user.email=a@example.com', 'commit', '-qm', 'First');
  for (const id of ids) expect((await prove(project, stage, id)).passed).toBe(true);
  return project;
}

it('asks git for the files of a project once for all the boxes of a gate', async () => {
  const project = await proven();
  const asked = await askedBy(async () => expect((await gateOf(project, stage)).open).toBe(true));
  expect(asked.filter((line) => line.startsWith('ls-files'))).toHaveLength(1);
  expect(asked).toHaveLength(new Set(asked).size);
});

it('asks it nothing twice to say where a project is', async () => {
  const project = await proven();
  const asked = await askedBy(() => whereOf(project));
  expect(asked.length).toBeGreaterThan(0);
  expect(asked).toHaveLength(new Set(asked).size);
});

it('asks again the next time: a file came in between', async () => {
  const project = await proven();
  const statuses = async () => (await gateOf(project, stage)).boxes.map(({ status }) => status);
  expect(await statuses()).toEqual(ids.map(() => 'ticked'));
  await writeFile(join(project.root, 'code/b.ts'), 'export {};\n');
  expect(await statuses()).toEqual(ids.map(() => 'empty'));
});

describe('the readers of one change', () => {
  const look = (project: Project) => inSharedReading(project.root, () => gateOf(project, stage));

  it('share one reading, also when one comes after another', async () => {
    const project = await proven();
    const alone = await askedBy(() => gateOf(project, stage));
    const asked = await askedBy(async () => {
      const [one, other] = await Promise.all([look(project), look(project)]);
      expect(other).toBe(one);
      expect(await look(project)).toBe(one);
    });
    expect(asked.length).toBeLessThanOrEqual(alone.length);
  });

  it('read again once they are told that something has changed', async () => {
    const project = await proven();
    expect((await look(project)).open).toBe(true);
    await writeFile(join(project.root, 'code/b.ts'), 'export {};\n');
    hasChanged(project.root);
    expect((await look(project)).open).toBe(false);
  });

  it('read again what this program has written itself, without being told', async () => {
    const project = await proven();
    const before = await look(project);
    await prove(project, stage, 'one');
    expect(await look(project)).not.toBe(before);
  });

  it('do not keep an answer that has failed: it is asked again', async () => {
    const project = await proven();
    const gate = file(project, 'stages/0.yaml');
    const before = await readFile(gate, 'utf8');
    await writeFile(gate, 'stage: {');
    await expect(look(project)).rejects.toThrow();
    await writeFile(gate, before);
    expect((await look(project)).open).toBe(true);
  });

  it('do not join one that is over for long: what changes without a word is seen', async () => {
    const project = await proven();
    expect((await look(project)).open).toBe(true);
    await writeFile(join(project.root, 'code/b.ts'), 'export {};\n');
    await expect.poll(async () => (await look(project)).open, { timeout: 2_000 }).toBe(false);
  });
});

it('never gives what decides the reading of somebody else', async () => {
  const project = await proven();
  await inSharedReading(project.root, () => gateOf(project, stage));
  await writeFile(join(project.root, 'code/b.ts'), 'export {};\n');
  expect((await gateOf(project, stage)).open).toBe(false);
});
