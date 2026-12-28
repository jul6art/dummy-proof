// The end of what the app signed. A program can cut the last lines of a file, or put an older one back: between the lines that
// are left, nothing is missing.
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  addWorkaround,
  ask,
  createProject,
  gateOf,
  type Keys,
  noteStrays,
  openProject,
  type Project,
  strangersOf,
  useKeys,
} from '@dummy-proof/engine';
import { answerStrangers, rule, waive } from '@dummy-proof/engine/person';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accept, change, developed, said, write } from './helpers/developed.ts';
import { installation } from './helpers/keys.ts';
import { box, file, folder, put, start, text } from './helpers/project.ts';
import { git } from './helpers/repository.ts';

const stage = { stage: 0 };
const [person, rulings] = ['person.jsonl', 'rulings.jsonl'];
let ours: Keys;
let heads: string;

beforeEach(async () => {
  heads = join(await folder(), 'heads');
  ours = { ...installation(), heads };
  useKeys(ours);
});
afterEach(() => useKeys(undefined));

const linesOf = async (project: Project, name = person) =>
  (await text(project, name))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as Record<string, unknown>);
/** The last lines of a file go, as if nothing had been said after the others. */
const cut = async (project: Project, count: number, name = person) =>
  put(project, name, (await text(project, name)).trim().split('\n').slice(0, -count).concat('').join('\n'));
const take = async (project: Project, isTaken = true) =>
  answerStrangers(project, { print: (await strangersOf(project))?.print ?? '', isTaken });
/** The app is closed, and opened again: it knows what it kept, and nothing else. */
const again = () => useKeys({ ...ours });

describe('the last lines that the app signed', () => {
  it('are missed when somebody takes them out, by the program of the agent too', async () => {
    const project = await start();
    await waive(project, stage, 'one', 'Not for this one');
    await waive(project, stage, 'two', 'Neither this one');
    const whole = await text(project, person);
    await cut(project, 1);
    for (const keys of [ours, { ...ours }, { key: ours.key, heads }]) {
      useKeys(keys);
      expect(await strangersOf(project)).toMatchObject({ lines: [], gone: ['.dummy-proof/person.jsonl 4'] });
      const { open, moved } = await gateOf(project, stage);
      expect(open).toBe(false);
      expect(moved).toMatchObject({ gone: ['.dummy-proof/person.jsonl 4'] });
    }
    // The one that is there again is the one that was missed.
    await put(project, person, whole);
    expect(await strangersOf(project)).toBeUndefined();
  });

  it('have a rank that no other line takes', async () => {
    const project = await start();
    await waive(project, stage, 'one', 'Not for this one');
    await cut(project, 1);
    again();
    await waive(project, stage, 'two', 'Neither this one');
    expect((await linesOf(project)).map(({ n }) => n)).toEqual([1, 2, 4]);
    expect(await strangersOf(project)).toMatchObject({ gone: ['.dummy-proof/person.jsonl 3'] });
  });

  it('are missed when all of them are gone, or another project is in their place', async () => {
    const [project, other] = [await start(), await start()];
    await waive(project, stage, 'one', 'Not for this one');
    await waive(other, stage, 'one', 'Of the other one');
    for (const words of ['', await text(other, person)]) {
      await put(project, person, words);
      again();
      const found = await strangersOf(project);
      expect(found?.gone).toEqual([1, 2, 3].map((n) => `.dummy-proof/person.jsonl ${n}`));
      expect((await gateOf(project, stage)).boxes.map(({ status }) => status)).toEqual(['empty', 'empty']);
    }
  });

  it('are the ones of the rulings too', async () => {
    const project = await start();
    const question = { text: 'Which one?', options: ['Yes', 'No'], recommended: 'Yes', why: 'It is simpler' };
    const [id = ''] = await ask(project, [question]);
    await rule(project, [{ id, answer: 'No' }]);
    await cut(project, 1, rulings);
    again();
    expect(await strangersOf(project)).toMatchObject({ gone: ['.dummy-proof/rulings.jsonl 1'] });
  });

  it('are taken as gone in one answer, and what is left still counts', async () => {
    const project = await start();
    await waive(project, stage, 'one', 'Not for this one');
    await waive(project, stage, 'two', 'Neither this one');
    await cut(project, 1);
    again();
    await take(project);
    expect(await strangersOf(project)).toBeUndefined();
    again();
    expect(await strangersOf(project)).toBeUndefined();
    expect((await gateOf(project, stage)).boxes.map(({ status }) => status)).toEqual(['waived', 'empty']);
    expect((await linesOf(project)).at(-1)).toMatchObject({ act: 'own', n: 5 });
  });

  it('are the ones that the app knows since it is open, whatever is put back beside', async () => {
    const project = await start();
    const before = [await text(project, person), await headsNow()] as const;
    await waive(project, stage, 'one', 'Not for this one');
    await put(project, person, before[0]);
    for (const [name, words] of before[1]) await writeFile(join(heads, name), words);
    expect(await strangersOf(project)).toMatchObject({ gone: ['.dummy-proof/person.jsonl 3'] });
  });

  it('are not missed when the change that wrote them was undone', async () => {
    useKeys(undefined);
    const project = await developed('base');
    useKeys(ours);
    await take(project);
    await write(project, change, said({ Adds: '`zones`' }));
    // The word of the person is written, then the batch that it adds cannot be.
    const obstacle = file(project, 'batches/zones/batch.yaml');
    await mkdir(obstacle, { recursive: true });
    const before = await text(project, person);
    await expect(accept(project)).rejects.toThrow();
    expect(await text(project, person)).toBe(before);
    // By the app that is still open, then by the one that is opened again.
    expect(await strangersOf(project)).toBeUndefined();
    again();
    expect(await strangersOf(project)).toBeUndefined();
    await rm(obstacle, { recursive: true });
    await accept(project);
    expect(await strangersOf(project)).toBeUndefined();
    await cut(project, 1);
    expect(await strangersOf(project)).toMatchObject({ gone: [expect.any(String)] });
  });
});

const headsNow = async () =>
  Promise.all(
    (await readdir(heads)).map(async (name) => [name, await readFile(join(heads, name), 'utf8')] as const),
  );

describe('a project whose end the app does not know', () => {
  it('is taken on once, and by nothing else than that', async () => {
    const project = await start();
    await waive(project, stage, 'one', 'Not for this one');
    await rm(heads, { recursive: true });
    again();
    expect(await strangersOf(project)).toMatchObject({ lines: [], head: true });
    // What they do meanwhile does not say that they saw it.
    await waive(project, stage, 'two', 'Neither this one');
    await take(project, false);
    expect(await strangersOf(project)).toMatchObject({ head: true });
    expect((await gateOf(project, stage)).open).toBe(false);
    await take(project);
    for (const keys of [ours, { ...ours }]) {
      useKeys(keys);
      expect(await strangersOf(project)).toBeUndefined();
      expect((await gateOf(project, stage)).open).toBe(true);
    }
    await cut(project, 1);
    again();
    expect(await strangersOf(project)).toMatchObject({ gone: [expect.any(String)] });
  });

  it.each([
    ['another program', (head: object) => ({ ...head, lines: {} })],
    ['another project', (head: object) => ({ ...head, root: '/elsewhere' })],
    ['nobody', () => 'nothing'],
  ])('is one whose end was written by %s', async (_, by) => {
    const project = await start();
    await waive(project, stage, 'one', 'Not for this one');
    for (const [name, words] of await headsNow())
      await writeFile(join(heads, name), JSON.stringify(by(JSON.parse(words) as object)));
    again();
    expect(await strangersOf(project)).toMatchObject({ head: true });
  });

  it('is one that has the end of another in the place of its own', async () => {
    const [project, other] = [await start(), await start()];
    await waive(project, stage, 'one', 'Not for this one');
    const all = await headsNow();
    const of = ({ root }: Project) => all.find(([, words]) => (JSON.parse(words) as Project).root === root);
    await writeFile(join(heads, of(project)?.[0] ?? ''), of(other)?.[1] ?? '');
    again();
    // What the person said here is still theirs.
    expect(await strangersOf(project)).toMatchObject({ lines: [], head: true });
    await take(project);
    again();
    for (const one of [project, other]) expect(await strangersOf(one)).toBeUndefined();
  });

  it('is not one that has another folder now, nor one that starts where another was', async () => {
    const project = await start();
    await waive(project, stage, 'one', 'Not for this one');
    const to = join(await folder(), 'moved');
    await rename(project.root, to);
    again();
    const moved = await openProject(to);
    expect(await strangersOf(moved)).toBeUndefined();
    await waive(moved, stage, 'two', 'Neither this one');
    again();
    expect(await strangersOf(moved)).toBeUndefined();
    await rm(join(to, '.dummy-proof'), { recursive: true });
    const other = await createProject(to, { documents: 'repository', checklist: [box('one')] });
    expect(await strangersOf(other)).toBeUndefined();
    again();
    expect(await strangersOf(other)).toBeUndefined();
  });

  it('is not a copy either: it misses what the first one did since, then goes on by itself', async () => {
    const project = await start();
    await waive(project, stage, 'one', 'Not for this one');
    const to = join(await folder(), 'copy');
    await cp(project.root, to, { recursive: true });
    await waive(project, stage, 'two', 'Neither this one');
    again();
    const copy = await openProject(to);
    expect(await strangersOf(copy)).toMatchObject({ gone: ['.dummy-proof/person.jsonl 4'] });
    await take(copy);
    expect(await strangersOf(copy)).toBeUndefined();
    await waive(copy, stage, 'two', 'Not in this one');
    again();
    for (const one of [project, copy]) expect(await strangersOf(one)).toBeUndefined();
  });

  it('is any project when the app keeps nothing of them', async () => {
    const { heads: _, ...keys } = ours;
    useKeys(keys);
    const project = await start();
    await waive(project, stage, 'one', 'Not for this one');
    await cut(project, 1);
    expect(await strangersOf(project)).toBeUndefined();
    await mkdir(heads, { recursive: true });
    expect(await readdir(heads)).toEqual([]);
  });
});

const workaround = {
  what: 'A version',
  files: ['ready.md'],
  why: 'It breaks',
  remove: 'Take the next one',
  check: 'It is out',
};

describe('the reference of the files of a stage', () => {
  it('is the last one that the app signed, and no other one', async () => {
    const project = await start();
    git(project, 'init', '-q');
    await noteStrays(project);
    const reference = 'proofs/raw/reference.json';
    expect(await strangersOf(project)).toBeUndefined();
    const before = await text(project, reference);
    await addWorkaround(project, workaround);
    const now = await text(project, reference);
    expect(now).not.toBe(before);
    await put(project, reference, before);
    for (const keys of [ours, { ...ours }, { key: ours.key, heads }]) {
      useKeys(keys);
      expect(await strangersOf(project)).toMatchObject({ reference: true });
    }
    await put(project, reference, now);
    expect(await strangersOf(project)).toBeUndefined();
  });

  it('is still the last one when the clock of the computer went back', async () => {
    const project = await start();
    git(project, 'init', '-q');
    await noteStrays(project);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() - 86_400_000 });
    try {
      await addWorkaround(project, workaround);
      expect(await strangersOf(project)).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});
