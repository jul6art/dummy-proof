import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  ask,
  awaySince,
  gateOf,
  meanwhileOf,
  noteTold,
  type Project,
  pendingOf,
  proposeRule,
  prove,
  type Question,
  readState,
  refusalToStop,
  remarksOf,
  requestWaiver,
  setAside,
  untold,
  whereOf,
} from '@dummy-proof/engine';
import {
  answerRule,
  comeBack,
  goOn,
  keepRemark,
  rule,
  ruleToRead,
  runBatches,
  stepAway,
  writeCorrections,
} from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { boxes, developed, made, next, read, statusOf, write } from './helpers/developed.ts';
import { put } from './helpers/project.ts';
import { git } from './helpers/repository.ts';
import { spies } from './helpers/spies.ts';

const core = join(import.meta.dirname, '../../pack-core');
const sources = { core, packs: core };
const question: Question = {
  text: 'How long is a slot?',
  options: ['Half an hour', 'An hour'],
  recommended: 'Half an hour',
  why: 'Most clinics do that',
};

/** The three batches after the first one, with a question in the one of the slots: only the one of the notes goes on. */
async function held(isAway = true): Promise<Project> {
  const project = await developed('base');
  if (isAway) await stepAway(project);
  await runBatches(project, ['slots', 'booking', 'notes'], boxes);
  expect(await prove(project, { batch: 'slots' }, 'red')).toMatchObject({ passed: true });
  await write(project, 'src/half.js', 'half a slot\n');
  await write(
    project,
    'tests/acceptance/base/works.js',
    (await read(project, 'tests/acceptance/base/works.js')) ?? '',
  );
  await ask(project, [question]);
  return project;
}

const redOf = async (project: Project) =>
  (await gateOf(project, { batch: 'slots' })).boxes.find(({ id }) => id === 'red')?.status;

it('is said by the person, on this computer, and ends when they are back', async () => {
  const project = await developed('base');
  expect(await awaySince(project)).toBeUndefined();
  expect(await meanwhileOf(project)).toBeUndefined();
  await stepAway(project);
  expect(await awaySince(project)).toMatch(/^\d{4}-/);
  expect(git(project, 'status', '--porcelain')).not.toContain('away');
  expect(await comeBack(project)).toMatchObject({ done: [], proven: 0, asked: 0 });
  expect(await awaySince(project)).toBeUndefined();
  await put(project, 'proofs/raw/away.json', '{ "since": 3 }');
  expect(await awaySince(project)).toBeUndefined();
});

it('lets a batch that needs no answer take the place of the one that waits, and gives it back whole', async () => {
  const project = await held();
  // The agent is told once what it can go on with. After that, it can stop.
  const refusal = await refusalToStop(project);
  expect(refusal).toContain('The person is away');
  expect(refusal).toContain('"batch_aside": "notes" takes its place');
  expect(await refusalToStop(project)).toBeUndefined();

  expect(await setAside(project, next)).toEqual({ aside: 'slots', started: 'notes' });
  expect(await statusOf(project)).toMatchObject({ slots: 'todo', notes: 'in-progress' });
  expect((await readState(project)).next).toEqual(['slots', 'booking']);
  // What it had changed is out of the way of the other one.
  expect(await read(project, 'src/half.js')).toBeUndefined();
  await made(project, 'notes');
  expect(git(project, 'show', '--stat', '--format=', 'HEAD')).not.toContain('half.js');
  // Nothing else goes on without the answer: the booking needs the slots.
  expect(await goOn(project, next)).toEqual({});
  expect((await whereOf(project)).for).toBe('answer');
  expect(await comeBack(project)).toMatchObject({ done: ['notes'], proven: 5, asked: 1 });

  const [{ id = '' } = {}] = (await pendingOf(project)) as { id?: string }[];
  await rule(project, [{ id, answer: 'An hour' }]);
  // The agent does not know it yet.
  expect(await goOn(project, next)).toEqual({});
  await noteTold(project, await untold(project));
  expect(await goOn(project, next)).toEqual({ started: 'slots' });
  expect(await readState(project)).toMatchObject({ batch: 'slots', next: ['booking'] });
  expect((await readState(project)).aside).toBeUndefined();
  expect(await read(project, 'src/half.js')).toBe('half a slot\n');
  expect(git(project, 'stash', 'list')).toBe('');
  // Its tests were seen red before any code: nobody could see that again.
  expect(await redOf(project)).toBe('ticked');
  await rm(join(project.root, 'src/half.js'));
  await write(project, 'src/slots.js', 'slots\n');
  for (const box of ['green', 'suite']) await prove(project, { batch: 'slots' }, box);
  git(project, 'add', '-A');
  git(project, 'commit', '-qm', 'feat: the batch slots');
  expect(await prove(project, { batch: 'slots' }, 'commit')).toMatchObject({ passed: true });
  expect(await goOn(project, next)).toEqual({ finished: 'slots', started: 'booking' });
});

it('leaves in the project what is of the person: a rule that they kept, a report that they sent', async () => {
  const project = await held();
  // The engine writes both for the person, and knows them as they are.
  await keepRemark(project, { text: 'No emoji', scope: 'project', wantsBox: false });
  const [{ id: remark = '' } = {}] = await remarksOf(project);
  await proposeRule(project, { remark, rule: 'No emoji in the texts.' }, sources);
  const { print = '' } = (await ruleToRead(project)) ?? {};
  await answerRule(project, sources, { print, isKept: true, hasBox: false });
  const screen = { name: 'Home', address: 'http://localhost:3000/' };
  const seen = { device: 'phone', width: 390, height: 844, image: Buffer.from('a screen') } as const;
  const pin = { picture: 0, device: 'phone', x: 0.5, y: 0.5, text: 'Too small' } as const;
  const { path: report } = await writeCorrections(project, [{ ...screen, shots: [seen] }], [pin]);
  const theirs = ['CLAUDE.md', report, report.replace(/\.md$/, '/home-phone.png')];
  const before = await Promise.all(theirs.map((path) => read(project, path)));
  expect(before).not.toContain(undefined);
  await setAside(project, next);
  expect(await Promise.all(theirs.map((path) => read(project, path)))).toEqual(before);
  expect(await read(project, 'src/half.js')).toBeUndefined();
  expect(git(project, 'show', '--name-only', '--format=', 'stash@{0}^3').trim()).toBe('src/half.js');
  // They are committed with the batch that comes next, and the other one comes back beside them.
  await made(project, 'notes');
  expect(git(project, 'show', '--name-only', '--format=', 'HEAD')).toContain('CLAUDE.md');
  await comeBack(project);
  const [{ id = '' } = {}] = (await pendingOf(project)) as { id?: string }[];
  await rule(project, [{ id, answer: 'An hour' }]);
  await noteTold(project, await untold(project));
  await goOn(project, next);
  expect((await readState(project)).aside).toBeUndefined();
  expect(await read(project, 'src/half.js')).toBe('half a slot\n');
});

it('starts no batch whose need is held, even done once, nor one whose need is only not done', async () => {
  // The slots are done, and what was asked in them has no answer yet: the booking needs them as they will be.
  const again = await held();
  await made(again, 'slots');
  expect(await readState(again)).toMatchObject({ batch: 'notes', next: ['booking'] });
  await made(again, 'notes');
  expect(await readState(again)).toMatchObject({ next: ['booking'] });
  expect(await statusOf(again)).toMatchObject({ slots: 'done', notes: 'done', booking: 'todo' });
  // Nothing holds the notes, but the base is to be done again.
  const undone = await held();
  const state = await readState(undone);
  const batches = state.batches.map((one) => (one.id === 'base' ? { ...one, status: 'reopened' } : one));
  await put(undone, 'state.json', JSON.stringify({ ...state, next: ['notes'], batches }));
  await expect(setAside(undone, next)).rejects.toThrow('No other batch of the range');
});

it('leaves in the stash what does not go back by itself, and says it until the batch is over', async () => {
  const project = await held();
  await setAside(project, next);
  await write(project, 'src/half.js', 'the half of a note\n');
  await made(project, 'notes');
  await comeBack(project);
  const [{ id = '' } = {}] = (await pendingOf(project)) as { id?: string }[];
  await rule(project, [{ id, answer: 'An hour' }]);
  await noteTold(project, await untold(project));
  await goOn(project, next);
  const { aside } = await readState(project);
  expect(git(project, 'show', `${aside?.slots}^3:src/half.js`)).toBe('half a slot\n');
  expect(await read(project, 'src/half.js')).toBe('the half of a note\n');
  expect(git(project, 'stash', 'list')).toContain('dummy-proof: slots');
});

it('puts nothing aside when the person is there, without a question, or with nothing else to do', async () => {
  const there = await held(false);
  expect(await refusalToStop(there)).toBeUndefined();
  await expect(setAside(there, next)).rejects.toThrow('The person is there');
  // As before: a question holds the whole range.
  expect(await goOn(there, next)).toEqual({});

  const project = await developed('base');
  await stepAway(project);
  await runBatches(project, ['slots', 'booking'], boxes);
  await expect(setAside(project, next)).rejects.toThrow('No question holds the batch');
  await ask(project, [question]);
  await write(project, 'src/half.js', 'half a slot\n');
  // It is told of what is left of this one.
  expect(await refusalToStop(project)).toMatch(/The person is away.*\n- red/);
  await expect(setAside(project, next)).rejects.toThrow('No other batch of the range');
  expect(await read(project, 'src/half.js')).toBe('half a slot\n');
  expect(git(project, 'stash', 'list')).toBe('');
});

it('puts nothing aside for a waiver, nor what the stage does not allow', async () => {
  const project = await developed('base');
  await stepAway(project);
  await runBatches(project, ['slots', 'notes'], boxes);
  await requestWaiver(project, { batch: 'slots' }, 'suite', 'The runner is slow');
  await expect(setAside(project, next)).rejects.toThrow('No question holds the batch');
  await ask(project, [question]);
  await expect(setAside(project, next)).rejects.toThrow('No other batch of the range');
  // What the stage does not allow is not hidden in the stash either.
  const other = await held();
  await write(other, 'docs/specs.md', '# Other\n');
  await expect(setAside(other, next)).rejects.toThrow('The stage does not allow these: docs/specs.md');
  expect(await read(other, 'docs/specs.md')).toBe('# Other\n');
});

it('leaves a box that waits for their signature empty, and stops the range there', async () => {
  const signed = await developed('base');
  await stepAway(signed);
  await runBatches(
    signed,
    ['slots', 'notes'],
    [...boxes, { id: 'seen', label: { en: 'Seen' }, expects: { type: 'signature', of: ['ready.md'] } }],
  );
  const place = { batch: 'slots' };
  await prove(signed, place, 'red');
  await write(signed, 'src/slots.js', 'slots\n');
  for (const box of ['green', 'suite']) await prove(signed, place, box);
  git(signed, 'add', '-A');
  git(signed, 'commit', '-qm', 'feat: the batch slots');
  await prove(signed, place, 'commit');
  expect(await prove(signed, place, 'seen')).toMatchObject({ passed: false });
  expect(await goOn(signed, next)).toEqual({});
  expect(await refusalToStop(signed)).toBeUndefined();
  expect((await gateOf(signed, place)).boxes.at(-1)).toMatchObject({ id: 'seen', status: 'empty' });
  expect(await whereOf(signed)).toMatchObject({ status: 'waiting', for: 'answer' });
});

describe.skipIf(process.platform === 'win32')('a program that the settings of a repository name', () => {
  it('does not run for a repository inside of this one', async () => {
    const project = await held();
    const { spy, seen } = await spies();
    const inner = { ...project, root: join(project.root, 'inner') };
    const deep = { ...project, root: join(inner.root, 'deep') };
    for (const [one, name] of [
      [deep, 'deep'],
      [inner, 'inner'],
    ] as const) {
      await write(one, 'a.txt', 'a\n');
      git(one, 'init', '-q');
      git(one, '-c', 'advice.addEmbeddedRepo=false', 'add', '-A');
      git(one, 'commit', '-qm', 'Inside');
      git(one, 'config', `filter.${name}.clean`, await spy(name));
      await write(one, '.git/info/attributes', `* filter=${name}\n`);
    }
    git(project, '-c', 'advice.addEmbeddedRepo=false', 'add', 'inner');
    git(project, 'commit', '-qm', 'With another one');
    // One of them has git work in another folder: it looks there with its settings all the same.
    git(deep, 'config', 'core.worktree', inner.root);
    for (const one of [inner, deep]) await write(one, 'a.txt', 'b\n');
    expect(await setAside(project, next)).toEqual({ aside: 'slots', started: 'notes' });
    expect(await read(project, 'src/half.js')).toBeUndefined();
    expect(await read(inner, 'a.txt')).toBe('b\n');
    expect(await seen()).toEqual([]);
    spawnSync('git', ['status'], { cwd: project.root, timeout: 5_000 });
    expect(await seen()).toContain('inner');
  });

  it('has git write nothing when one inside names a folder out of itself', async () => {
    const project = await held();
    const inner = { ...project, root: join(project.root, 'inner') };
    await write(inner, 'a.txt', 'a\n');
    git(inner, 'init', '-q');
    git(inner, 'add', '-A');
    git(inner, 'commit', '-qm', 'Inside');
    const commit = git(inner, 'rev-parse', 'HEAD').trim();
    git(project, '-c', 'advice.addEmbeddedRepo=false', 'add', 'inner');
    git(project, 'commit', '-qm', 'With another one');
    const inside = async (name: string, says = name) => {
      git(inner, 'update-index', '--add', '--cacheinfo', `160000,${commit},${name}`);
      // Git refuses to write such a name, and reads it: the file is changed by hand, with its sum. Never the name of this one
      // itself: git would start again for ever, if it was asked.
      const index = join(inner.root, '.git/index');
      const words = (await readFile(index)).subarray(0, -20).toString('latin1').replace(name, says);
      const bytes = Buffer.from(words, 'latin1');
      await writeFile(index, Buffer.concat([bytes, createHash('sha1').update(bytes).digest()]));
    };
    await inside('xx/other', '../other');
    expect(git(inner, 'ls-files')).toContain('../other');
    await expect(setAside(project, next)).rejects.toMatchObject({
      code: 'git',
      message: expect.stringContaining('../other'),
    });
    expect(await read(project, 'src/half.js')).toBe('half a slot\n');
    // One that comes back to itself by a link is looked at once.
    await rm(join(inner.root, '.git/index'));
    await symlink('..', join(inner.root, 'link'));
    await inside('xxxx/inner', 'link/inner');
    expect(await setAside(project, next)).toEqual({ aside: 'slots', started: 'notes' });
  });

  it('does not run when a batch comes back on what another one has changed', async () => {
    const project = await held();
    const { spy, seen } = await spies();
    await write(project, 'src/both.js', 'both\n');
    git(project, 'add', 'src/both.js');
    git(project, 'commit', '-qm', 'A file of both');
    git(project, 'config', 'merge.spy.driver', await spy('driver', 'exit 0'));
    await write(project, '.git/info/attributes', 'src/both.js merge=spy\n');
    await write(project, 'src/both.js', 'slots\n');
    await setAside(project, next);
    await write(project, 'src/both.js', 'notes\n');
    await made(project, 'notes');
    const [{ id = '' } = {}] = (await pendingOf(project)) as { id?: string }[];
    await rule(project, [{ id, answer: 'An hour' }]);
    await noteTold(project, await untold(project));
    await comeBack(project);
    expect(await goOn(project, next)).toEqual({ started: 'slots' });
    expect(await seen()).toEqual([]);
    // It did not go back by itself: it is still there for the person.
    expect(git(project, 'stash', 'list')).not.toBe('');
  });
});
