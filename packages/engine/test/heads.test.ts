// The end of what the app signed. A program can cut the last lines of a file, or put an older one back: between the lines that
// are left, nothing is missing.
import { access, cp, mkdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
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
  rememberHeads,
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
  heads = join(await folder(), 'heads.json');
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
    for (const [words, from] of [
      ['', []],
      [await text(other, person), ['project']],
    ] as const) {
      await put(project, person, words);
      again();
      const found = await strangersOf(project);
      expect(found?.gone).toEqual([1, 2, 3].map((n) => `.dummy-proof/person.jsonl ${n}`));
      expect(found?.lines.map((line) => line.from)).toEqual(from);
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
    const [before, older] = [await text(project, person), await readFile(heads, 'utf8')];
    await waive(project, stage, 'one', 'Not for this one');
    await put(project, person, before);
    await writeFile(heads, older);
    expect(await strangersOf(project)).toMatchObject({ gone: ['.dummy-proof/person.jsonl 3'] });
  });

  it('are the ones that it knew when it opened, before it looks at the project', async () => {
    const project = await start();
    const [before, older] = [await text(project, person), await readFile(heads, 'utf8')];
    await waive(project, stage, 'one', 'Not for this one');
    again();
    await rememberHeads();
    await put(project, person, before);
    await writeFile(heads, older);
    expect(await strangersOf(project)).toMatchObject({ gone: ['.dummy-proof/person.jsonl 3'] });
  });

  it('are all of the ones that were written together', async () => {
    const project = await start();
    const question = { text: 'Which one?', options: ['Yes', 'No'], recommended: 'Yes', why: 'It is simpler' };
    const ids = await ask(project, [question, { ...question, text: 'And this one?' }]);
    await rule(
      project,
      ids.map((id) => ({ id, answer: 'No' })),
    );
    expect(await linesOf(project, rulings)).toHaveLength(2);
    await cut(project, 1, rulings);
    again();
    expect(await strangersOf(project)).toMatchObject({ gone: ['.dummy-proof/rulings.jsonl 2'] });
  });

  it('are kept for each project, when they are written at the same time', async () => {
    const projects = await Promise.all([start(), start(), start()]);
    await Promise.all(projects.map((one) => waive(one, stage, 'one', 'Not for this one')));
    again();
    for (const one of projects) {
      expect(await strangersOf(one)).toBeUndefined();
      await cut(one, 1);
      expect(await strangersOf(one)).toMatchObject({ gone: ['.dummy-proof/person.jsonl 3'] });
    }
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

interface List {
  heads: { project: string; root: string; lines: Record<string, number>; reference: number }[];
}
const listNow = async () => JSON.parse(await readFile(heads, 'utf8')) as List;

describe('a project whose end the app does not know', () => {
  it('is taken on once, and by nothing else than that', async () => {
    const project = await start();
    await waive(project, stage, 'one', 'Not for this one');
    await rm(heads);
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
    [
      'another program',
      (list: List) => ({ ...list, heads: list.heads.map((one) => ({ ...one, lines: {} })) }),
    ],
    ['somebody who takes it out', (list: List) => ({ ...list, heads: [] })],
    ['somebody without a key', ({ heads }: List) => ({ heads })],
    ['nobody', () => 'nothing'],
  ])('is one whose end was written by %s', async (_, by) => {
    const project = await start();
    await waive(project, stage, 'one', 'Not for this one');
    await writeFile(heads, JSON.stringify(by(await listNow())));
    again();
    expect(await strangersOf(project)).toMatchObject({ head: true });
  });

  it('is each of them, when somebody takes out what the app knows of one', async () => {
    const [project, other] = [await start(), await start()];
    await waive(project, stage, 'one', 'Not for this one');
    const to = join(await folder(), 'moved');
    await rename(project.root, to);
    again();
    const moved = await openProject(to);
    await waive(moved, stage, 'two', 'Neither this one');
    const list = await listNow();
    // Where it was says less than what they signed since: nothing is left of it.
    expect(list.heads.map(({ root }) => root).sort()).toEqual([other.root, to].sort());
    await writeFile(heads, JSON.stringify({ ...list, heads: list.heads.filter(({ root }) => root !== to) }));
    await cut(moved, 1);
    again();
    // What the person said is still theirs.
    for (const one of [moved, other]) expect(await strangersOf(one)).toMatchObject({ lines: [], head: true });
    for (const one of [moved, other]) await take(one);
    again();
    for (const one of [moved, other]) expect(await strangersOf(one)).toBeUndefined();
  });

  it.each(['back where it was', 'behind a link'])(
    'is not forgotten once it moved, and is %s',
    async (how) => {
      const project = await start();
      await waive(project, stage, 'one', 'Not for this one');
      const to = join(await folder(), 'moved');
      await rename(project.root, to);
      again();
      const moved = await openProject(to);
      await waive(moved, stage, 'two', 'Neither this one');
      await cut(moved, 1);
      // What the app knew of the first folder says less than what they signed since.
      await rename(to, project.root);
      if (how === 'behind a link') await symlink(project.root, to);
      again();
      const found = await openProject(how === 'behind a link' ? to : project.root);
      expect(await strangersOf(found)).toMatchObject({ gone: ['.dummy-proof/person.jsonl 4'] });
    },
  );

  it('is not forgotten when a copy goes on before it is opened where it is now', async () => {
    const boxes = ['one', 'two', 'three'];
    const project = await createProject(await folder(), {
      documents: 'repository',
      checklist: boxes.map((id) => box(id)),
    });
    const [to, moved] = [join(await folder(), 'copy'), join(await folder(), 'moved')];
    await cp(project.root, to, { recursive: true });
    const copy = await openProject(to);
    await waive(copy, stage, 'one', 'Only in the copy');
    for (const id of boxes) await waive(project, stage, id, 'Not in this one');
    await rename(project.root, moved);
    await waive(copy, stage, 'two', 'Neither in the copy');
    await cut({ ...project, root: moved }, 1);
    again();
    expect(await strangersOf(await openProject(moved))).toMatchObject({
      gone: ['.dummy-proof/person.jsonl 5'],
    });
  });

  it('is not one whose copy went further, then was thrown away', async () => {
    const project = await start();
    const to = join(await folder(), 'copy');
    await cp(project.root, to, { recursive: true });
    await waive(await openProject(to), stage, 'one', 'Only in the copy');
    await rm(to, { recursive: true });
    again();
    expect(await strangersOf(project)).toBeUndefined();
    await waive(project, stage, 'two', 'Neither this one');
    again();
    expect(await strangersOf(project)).toBeUndefined();
  });

  it('is not one that took the folder of another, nor the one that was there', async () => {
    const [first, second] = [await start(), await start()];
    await waive(first, stage, 'one', 'Said in the first one');
    const aside = join(await folder(), 'aside');
    await rename(first.root, aside);
    await rename(second.root, first.root);
    again();
    const [here, there] = [await openProject(first.root), await openProject(aside)];
    for (const one of [here, there]) expect(await strangersOf(one)).toBeUndefined();
    expect((await gateOf(here, stage)).boxes.map(({ status }) => status)).toEqual(['empty', 'empty']);
    expect((await gateOf(there, stage)).boxes.map(({ status }) => status)).toEqual(['waived', 'empty']);
    for (const one of [here, there]) await waive(one, stage, 'two', 'Now this one too');
    again();
    for (const [one, last] of [
      [here, 3],
      [there, 4],
    ] as const) {
      expect(await strangersOf(one)).toBeUndefined();
      await cut(one, 1);
      expect(await strangersOf(one)).toMatchObject({ gone: [`.dummy-proof/person.jsonl ${last}`] });
    }
  });

  it('is not a copy that goes on less far than another one', async () => {
    const project = await start();
    const to = join(await folder(), 'copy');
    await cp(project.root, to, { recursive: true });
    const copy = await openProject(to);
    await waive(copy, stage, 'one', 'Not in this one');
    for (const id of ['one', 'two']) await waive(project, stage, id, 'Not here either');
    again();
    for (const one of [project, copy]) expect(await strangersOf(one)).toBeUndefined();
    await cut(project, 1);
    expect(await strangersOf(project)).toMatchObject({ gone: ['.dummy-proof/person.jsonl 4'] });
    expect(await strangersOf(copy)).toBeUndefined();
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
    await expect(access(heads)).rejects.toThrow();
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
    const [before, older] = [await text(project, reference), await readFile(heads, 'utf8')];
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
    // By the app that is open, whatever is put back beside.
    useKeys(ours);
    await rememberHeads();
    await writeFile(heads, older);
    await put(project, reference, before);
    expect(await strangersOf(project)).toMatchObject({ reference: true });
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
