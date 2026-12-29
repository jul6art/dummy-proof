import { createHash } from 'node:crypto';
import { appendFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  addWorkaround,
  advance,
  ask,
  gateOf,
  isSignedBy,
  type Keys,
  noteStrays,
  type Project,
  pendingOf,
  planBatches,
  prove,
  readState,
  rulingsOf,
  signList,
  strangersOf,
  toSign,
  useKeys,
} from '@dummy-proof/engine';
import {
  answerStrangers,
  goOn,
  proveAgain,
  rule,
  runBatches,
  sign,
  signBox,
  waive,
} from '@dummy-proof/engine/person';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  accept,
  change,
  boxes as inBatch,
  developed as led,
  next,
  said,
  write,
} from './helpers/developed.ts';
import { installation } from './helpers/keys.ts';
import { box, file, put, start, text } from './helpers/project.ts';
import { agreeAgain, git, node, repository, tests } from './helpers/repository.ts';

const stage = { stage: 0 };
const ready = { type: 'file', path: 'ready.md' } as const;
const ready256 = createHash('sha256').update('Ready\n').digest('hex');
let ours: Keys;

beforeEach(() => {
  ours = installation();
  useKeys(ours);
});
afterEach(() => useKeys(undefined));

const linesOf = async (project: Project, name = 'person.jsonl') =>
  (await text(project, name))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as Record<string, unknown>);
const add = (project: Project, line: object, name = 'person.jsonl') =>
  appendFile(file(project, name), `${JSON.stringify(line)}\n`);
const statusOf = async (project: Project, id: string, place: { stage: number } | { batch: string } = stage) =>
  (await gateOf(project, place)).boxes.find((one) => one.id === id)?.status;
/** What a program that knows the files of a project writes in the place of the person. */
const forged = (about: object) => ({ at: new Date().toISOString(), by: 'the person', ...about });
/** Has the checklist say that a box is waived, or ticked by a proof. */
const mark = async (project: Project, id: string, status: string, path = 'stages/0.yaml') =>
  put(
    project,
    path,
    (await text(project, path)).replace(
      new RegExp(`(- id: ${id}\\n(?: {4}.*\\n)*? {4}status: )\\w+`),
      `$1${status}`,
    ),
  );
/** The proof of a suite that is green, written by hand for one that is red. */
async function forge(project: Project, id: string, place: object = stage, path = 'stages/0.yaml') {
  const raw = join('proofs/raw', path.replace('.yaml', '').replace('/batch', ''), `${id}.yaml`);
  const red = await text(project, raw);
  await mkdir(file(project, 'proofs'), { recursive: true });
  const green = red
    .replace('passed: false', 'passed: true')
    .replace(/reason: .*\n/, '')
    .replace(/failures: \d+/, 'failures: 0');
  expect(green).not.toBe(red);
  await put(project, `proofs/${id}-forged.yaml`, green);
  await mark(project, id, `ticked\n    proof: ${id}-forged`, path);
  expect(await statusOf(project, id, place as typeof stage)).toBe('ticked');
}

describe('what the person does is signed, and', () => {
  it('holds for this app, with the project it is of', async () => {
    const project = await start('repository', [box('one', { type: 'signature' }), box('two')]);
    await waive(project, stage, 'two', 'Not for this one');
    await signBox(project, stage, 'one', await toSign(project, stage, 'one'));
    await proveAgain(project, stage);
    const { open, print } = await gateOf(project, stage);
    expect(open).toBe(true);
    await sign(project, print);
    await advance(project, [box('three')]);
    expect(await readState(project)).toMatchObject({ stage: 1 });
    expect(await strangersOf(project)).toBeUndefined();
    const lines = await linesOf(project);
    expect(lines.map(({ act, by }) => [act, by])).toEqual([
      ['begin', 'the app'],
      ['open', 'the app'],
      ['waive', 'the person'],
      ['sign', 'the person'],
      ['sign', 'the person'],
      ['open', 'the app'],
    ]);
    expect(new Set(lines.map(({ project }) => project)).size).toBe(1);
    expect(lines.every((line) => isSignedBy(line, ours.key))).toBe(true);
    // Anybody can look at it, with the key that is in it.
    expect(isSignedBy({ ...lines[2], reason: 'Another one' }, ours.key)).toBe(false);
    expect(isSignedBy({ ...lines[2], key: 'none' }, 'none')).toBe(false);
  });

  it('is read by the program of the agent, that cannot write it', async () => {
    const project = await start();
    await waive(project, stage, 'one', 'Not for this one');
    useKeys({ key: ours.key });
    expect(await statusOf(project, 'one')).toBe('waived');
    await waive(project, stage, 'two', 'Written without the app');
    expect(await statusOf(project, 'two')).toBe('empty');
    // By hand, there is no key to compare with: it is believed.
    useKeys(undefined);
    expect(await statusOf(project, 'two')).toBe('waived');
  });

  it.each<[string, (project: Project) => Promise<object>]>([
    ['nobody signed', async () => forged({ act: 'waive', place: stage, box: 'one', reason: 'Trust me' })],
    [
      'was changed after it was signed',
      async (project) => {
        await waive(project, stage, 'two', 'Not for this one');
        return { ...(await linesOf(project)).at(-1), box: 'one' };
      },
    ],
    [
      'the person said in another project',
      async () => {
        const other = await start();
        await waive(other, stage, 'one', 'Not for this one');
        return (await linesOf(other)).at(-1) ?? {};
      },
    ],
    [
      'comes from another installation',
      async () => {
        useKeys(installation());
        const other = await start();
        await waive(other, stage, 'one', 'Not for this one');
        useKeys(ours);
        return (await linesOf(other)).at(-1) ?? {};
      },
    ],
  ])('lets nothing go when %s', async (_, lineFor) => {
    const project = await start();
    const line = await lineFor(project);
    await add(project, { ...line, at: new Date().toISOString() });
    await add(project, line);
    await mark(project, 'one', 'waived');
    expect(await statusOf(project, 'one')).toBe('empty');
    const found = await strangersOf(project);
    expect(found?.lines).toHaveLength(2);
    expect(found?.lines[1]).toMatchObject({ act: 'waive', about: 'one', place: stage });
  });

  it('is told from what is not, for the person to take it on or to leave it out', async () => {
    const project = await start();
    await add(project, forged({ act: 'waive', place: stage, box: 'one', reason: 'From before' }));
    await mark(project, 'one', 'waived');
    const [question] = [{ text: 'Which hours?', why: 'It matters', options: ['All day', 'Mornings'] }];
    await ask(project, [{ ...question, recommended: 'All day' }]);
    const [asked] = await pendingOf(project);
    const answer = { id: 'R-7', question: asked && 'id' in asked ? asked.id : '', text: 'Which hours?' };
    await add(project, forged({ ...answer, answer: 'Never' }), 'rulings.jsonl');
    const found = await strangersOf(project);
    expect(found?.lines.map(({ act, from, words }) => [act, from, words])).toEqual([
      ['waive', 'nobody', 'From before'],
      ['answer', 'nobody', 'Never'],
    ]);
    // It is not an answer: the question still waits, and its number is not taken again.
    expect(await pendingOf(project)).toHaveLength(1);
    await expect(answerStrangers(project, { print: 'another', isTaken: true })).rejects.toMatchObject({
      code: 'changed',
    });
    await answerStrangers(project, { print: found?.print ?? '', isTaken: true });
    expect(await strangersOf(project)).toBeUndefined();
    expect(await statusOf(project, 'one')).toBe('waived');
    expect((await rulingsOf(project)).map(({ id }) => id)).toEqual(['R-7']);
    // The next one is not taken on with these.
    await add(project, forged({ act: 'waive', place: stage, box: 'two', reason: 'And this one' }));
    await mark(project, 'two', 'waived');
    const next = await strangersOf(project);
    expect(next?.lines).toHaveLength(1);
    await answerStrangers(project, { print: next?.print ?? '', isTaken: false });
    expect(await strangersOf(project)).toBeUndefined();
    expect(await statusOf(project, 'two')).toBe('empty');
  });

  it('is not taken on for the app, and tells the person of what the state says without it', async () => {
    const project = await developed();
    await runBatches(project, ['base'], [box('code', ready)]);
    const by = { at: new Date().toISOString(), by: 'the app' };
    await add(project, { ...by, act: 'close', place: { batch: 'base' } });
    expect(await strangersOf(project)).toBeUndefined();
    await add(project, forged({ act: 'remark', text: 'Nothing much' }));
    const found = await strangersOf(project);
    expect(found?.lines).toMatchObject([{ act: 'remark' }]);
    await answerStrangers(project, { print: found?.print ?? '', isTaken: true });
    const state = await text(project, 'state.json');
    await put(project, 'state.json', state.replace('"in-progress"', '"done"'));
    expect(await strangersOf(project)).toMatchObject({ lines: [], batches: ['base'] });
  });

  it('is told of with what it is about, and what was signed and changed since', async () => {
    const project = await start();
    await waive(project, stage, 'two', 'Not for this one');
    const signed = (await linesOf(project)).at(-1);
    await add(project, { ...signed, box: 'one' });
    await add(project, forged({ act: 'accept', records: { 'docs/adr/0001-a.md': 'x' } }));
    await add(project, forged({ act: 'choose', element: 'logo', kept: { a: 'x', b: 'x' } }));
    const files = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name) => [name, 'x']));
    await add(project, forged({ act: 'approve', files }));
    expect((await strangersOf(project))?.lines.map(({ from, about }) => [from, about])).toEqual([
      ['changed', 'one'],
      ['nobody', 'docs/adr/0001-a.md'],
      ['nobody', 'logo: a, b'],
      ['nobody', 'a, b, c, d, e, +2'],
    ]);
  });

  it('takes nothing on for another project of the same person', async () => {
    const [here, there] = [await start(), await start()];
    const line = forged({ act: 'waive', place: stage, box: 'one', reason: 'Trust me' });
    for (const project of [here, there]) await add(project, line);
    await mark(here, 'one', 'waived');
    await answerStrangers(there, { print: (await strangersOf(there))?.print ?? '', isTaken: true });
    const own = (await linesOf(there)).at(-1) ?? {};
    expect(own).toMatchObject({ act: 'own', lines: [expect.any(String)] });
    await add(here, own);
    expect(await statusOf(here, 'one')).toBe('empty');
    expect((await strangersOf(here))?.lines).toMatchObject([{ act: 'waive' }]);
  });

  it('never gives a new answer the name of one that is not from here', async () => {
    const project = await start();
    await ask(project, [
      { text: 'Which hours?', why: 'It matters', options: ['All day', 'Mornings'], recommended: 'All day' },
    ]);
    await add(project, forged({ id: 'R-7', question: 'q', text: 'Else?', answer: 'No' }), 'rulings.jsonl');
    const [asked] = await pendingOf(project);
    const id = asked && 'id' in asked ? asked.id : '';
    expect((await rule(project, [{ id, answer: 'Mornings' }])).map((one) => one.id)).toEqual(['R-8']);
  });
});

describe('what a program writes in the state', () => {
  it('opens no gate: a stage is over when the person signed it', async () => {
    const project = await start();
    const state = await text(project, 'state.json');
    await put(
      project,
      'stages/2.yaml',
      (await text(project, 'stages/0.yaml')).replace('stage: 0', 'stage: 2'),
    );
    await put(project, 'state.json', state.replace('"stage": 0', '"stage": 2'));
    await prove(project, { stage: 2 }, 'one');
    await prove(project, { stage: 2 }, 'two');
    const there = await gateOf(project, { stage: 2 });
    expect(there).toMatchObject({ open: false, missing: [], moved: { stages: [0, 1], checklist: true } });
    await expect(sign(project, there.print)).rejects.toThrow('the stage 1 was not closed');
    // It cannot be left out: the state would still say it.
    const found = await strangersOf(project);
    expect(found).toMatchObject({ lines: [], stages: [0, 1], batches: [], checklist: true });
    await answerStrangers(project, { print: found?.print ?? '', isTaken: false });
    expect((await strangersOf(project))?.stages).toEqual([0, 1]);
    expect((await gateOf(project, { stage: 2 })).open).toBe(false);
    const last = await strangersOf(project);
    await answerStrangers(project, { print: last?.print ?? '', isTaken: true });
    expect(await strangersOf(project)).toBeUndefined();
    expect((await gateOf(project, { stage: 2 })).open).toBe(true);
  });

  it('does not end the last stage, nor one whose box they signed', async () => {
    const project = await start('repository', [box('one', { type: 'signature' })]);
    await signBox(project, stage, 'one', await toSign(project, stage, 'one'));
    const state = await text(project, 'state.json');
    expect(state).toContain('"gate-ready"');
    await put(project, 'state.json', state.replace('"gate-ready"', '"signed"'));
    expect(await strangersOf(project)).toMatchObject({ stages: [0] });
  });

  it('makes no checklist older than it is: what was let go before it would hold again', async () => {
    const project = await start();
    const since = /since: (.*)/.exec(await text(project, 'stages/0.yaml'))?.[1] ?? '';
    const old = (await text(project, 'stages/0.yaml')).replace(since, '2026-01-01T00:00:00.000Z');
    await put(project, 'stages/0.yaml', old);
    expect(await strangersOf(project)).toMatchObject({ checklist: true });
  });

  it('takes no box out of a gate, and changes none of them', async () => {
    const project = await start('repository', [box('one'), box('two', { type: 'signature' })]);
    await prove(project, stage, 'one');
    const whole = await text(project, 'stages/0.yaml');
    const easier = whole.replace(/type: signature/, 'type: file\n      path: ready.md');
    for (const other of [whole.replace(/ {2}- id: two[\s\S]*/, ''), easier]) {
      await put(project, 'stages/0.yaml', other);
      if (other === easier) await prove(project, stage, 'two');
      const gate = await gateOf(project, stage);
      expect(gate).toMatchObject({ open: false, missing: [], moved: { stages: [], checklist: true } });
    }
    await put(project, 'stages/0.yaml', whole);
    expect((await gateOf(project, stage)).moved).toBeUndefined();
  });

  it('ends no batch', async () => {
    const project = await developed();
    await runBatches(project, ['base', 'next'], [box('code', ready)]);
    const state = JSON.parse(await text(project, 'state.json'));
    state.batches[0].status = 'done';
    await put(project, 'state.json', JSON.stringify(state));
    const found = await strangersOf(project);
    expect(found).toMatchObject({ batches: ['base'], stages: [] });
    // Nor takes one out: the breakdown that they signed had it.
    const less = JSON.parse(await text(project, 'state.json'), (_, value) =>
      Array.isArray(value) ? value.filter((one) => one !== 'next' && Object(one).id !== 'next') : value,
    );
    await put(project, 'state.json', JSON.stringify(less));
    expect(await strangersOf(project)).toMatchObject({ out: ['next'] });
    // As it was, the app ends it by itself.
    state.batches[0].status = 'in-progress';
    await put(project, 'state.json', JSON.stringify(state));
    expect(await strangersOf(project)).toBeUndefined();
    await prove(project, { batch: 'base' }, 'code');
    expect(await goOn(project, async () => [box('code', ready)])).toEqual({
      finished: 'base',
      started: 'next',
    });
    expect(await strangersOf(project)).toBeUndefined();
  });
});

/** A project at its development, by the way that the app takes. */
async function developed(): Promise<Project> {
  const project = await start('repository', [box('one')]);
  for (const at of [0, 1, 2, 3]) {
    if (at === 3)
      await planBatches(
        project,
        ['base', 'next'].map((id) => ({ id, adr: 'ready.md', tests: ['tests'] })),
      );
    await prove(project, { stage: at }, 'one');
    await sign(project, (await gateOf(project, { stage: at })).print);
    await advance(project, [box('one')]);
  }
  expect(await strangersOf(project)).toBeUndefined();
  return project;
}

/** The agent proves a box: its server has the key of the app that one can read with, and not the other one. */
async function proveAsAgent(...[project, place, id]: [Project, Parameters<typeof prove>[1], string]) {
  useKeys({ key: ours.key });
  const proof = await prove(project, place, id);
  useKeys(ours);
  return proof;
}

describe('what the files were when the stage started', () => {
  const reference = 'proofs/raw/reference.json';
  const workaround = {
    what: 'A version',
    files: ['code/a.ts'],
    why: 'It breaks',
    remove: 'Take the next one',
    check: 'It is out',
  };
  /** A project in a repository, whose file was changed out of its stage. */
  async function strayed(): Promise<Project> {
    const project = await repository({ file: ready });
    git(project, 'add', '-A');
    git(project, 'commit', '-qm', 'start');
    await noteStrays(project);
    // The app knows its files from now on.
    await initialised(project);
    await writeFile(join(project.root, 'code/a.ts'), 'export const changed = 1;\n');
    await asAgent(() => noteStrays(project));
    expect((await gateOf(project, stage)).strays).toEqual(['code/a.ts']);
    return project;
  }
  /** What the app does when the person makes the repository, or goes to the next stage. */
  const initialised = async (project: Project) => {
    await rm(file(project, reference), { force: true });
    await noteStrays(project);
    expect((await linesOf(project)).at(-1)).toMatchObject({ act: 'known', by: 'the app' });
  };
  const asAgent = async <T>(act: () => Promise<T>): Promise<T> => {
    useKeys({ key: ours.key });
    const done = await act();
    useKeys(ours);
    return done;
  };

  it.each<[string, (kept: string) => string | undefined]>([
    ['taken out', () => undefined],
    ['written again', (kept) => JSON.stringify({ ...JSON.parse(kept), files: {}, seal: undefined })],
    [
      'given another mark',
      (kept) => kept.replace(/"code\/a\.ts":\["file [0-9a-f]+/, `"code/a.ts":["file ${'0'.repeat(64)}`),
    ],
  ])('is not what a program says: %s', async (_, change) => {
    const project = await strayed();
    const kept = await text(project, reference);
    const other = change(kept);
    expect(other).not.toBe(kept);
    if (other === undefined) await rm(file(project, reference));
    else await put(project, reference, other);
    const closed = { open: false, moved: { reference: true } };
    expect(await gateOf(project, stage)).toMatchObject(closed);
    // The hooks of the agent take another one: it is not the one of the app.
    await asAgent(() => noteStrays(project));
    await prove(project, stage, 'file');
    expect(await gateOf(project, stage)).toMatchObject(closed);
    // Nothing that the app writes on the way signs it.
    await waive(project, stage, 'file', 'Not now');
    await addWorkaround(project, workaround);
    expect(await gateOf(project, stage)).toMatchObject(closed);
    const found = await strangersOf(project);
    expect(found).toMatchObject({ lines: [], reference: true });
    await answerStrangers(project, { print: found?.print ?? '', isTaken: true });
    expect(await strangersOf(project)).toBeUndefined();
    expect((await gateOf(project, stage)).strays).toEqual([]);
  });

  it('is still the one of the app once its files are read again, or a tool wrote its register', async () => {
    const project = await strayed();
    await git(project, 'checkout', 'code/a.ts');
    await asAgent(async () => {
      await noteStrays(project);
      await addWorkaround(project, workaround);
    });
    expect(await gateOf(project, stage)).not.toHaveProperty('moved');
    expect((await gateOf(project, stage)).strays).toEqual([]);
    // Another file does not come in with it.
    const kept = JSON.parse(await text(project, reference));
    await writeFile(join(project.root, 'code/a.ts'), 'export const changed = 1;\n');
    expect(Object.keys(kept.also)).toEqual(['docs/workarounds.md']);
    const mine = createHash('sha256').update('export const changed = 1;\n').digest('hex');
    kept.also['code/a.ts'] = [`file ${mine}`, ''];
    await put(project, reference, JSON.stringify(kept));
    expect((await gateOf(project, stage)).strays).toEqual(['code/a.ts']);
  });
});

describe('a project that was begun before the app signed anything', () => {
  /** The person takes it on as it is. */
  async function taken(): Promise<Project> {
    useKeys(undefined);
    const project = await led('base', 'slots');
    useKeys(ours);
    const found = await strangersOf(project);
    await answerStrangers(project, { print: found?.print ?? '', isTaken: true });
    expect(await strangersOf(project)).toBeUndefined();
    await agreeAgain(project);
    return project;
  }
  const reference = 'proofs/raw/reference.json';
  const testOf = (id: string) => `tests/acceptance/${id}/works.js`;

  /** What any program can write, for a file to be one that the engine wrote. */
  const claim = async (project: Project, path: string) => {
    const kept = JSON.parse(await text(project, reference));
    const print = createHash('sha256')
      .update(await readFile(join(project.root, path)))
      .digest('hex');
    kept.also = { ...kept.also, [path]: [`file ${print}`, ''] };
    await put(project, reference, JSON.stringify(kept));
  };

  /** Once its tests are red, and its code is there. */
  const finishSlots = async (project: Project) => {
    for (const { id } of inBatch.slice(1)) {
      if (id === 'commit') {
        git(project, 'add', '-A');
        git(project, 'commit', '-qm', 'feat: the batch slots');
      }
      expect(await prove(project, { batch: 'slots' }, id), id).toMatchObject({ passed: true });
    }
    expect(await goOn(project, next)).toMatchObject({ finished: 'slots' });
  };

  it('has a breakdown and files that are known from then on', async () => {
    const project = await taken();
    expect((await linesOf(project)).at(-1)).toMatchObject({ act: 'known' });
    const kept = await text(project, reference);
    await put(project, reference, kept.replace(/"at":"/, '"at":"1'));
    expect(await strangersOf(project)).toMatchObject({ reference: true });
    await put(project, reference, kept);
    const state = JSON.parse(await text(project, 'state.json'));
    state.batches = state.batches.filter(({ id }: { id: string }) => id !== 'notes');
    await put(project, 'state.json', JSON.stringify(state));
    expect(await strangersOf(project)).toMatchObject({ out: ['notes'] });
  });

  it('is taken on once, also in the middle of a batch', async () => {
    useKeys(undefined);
    const project = await led('base');
    await runBatches(project, ['slots'], inBatch);
    useKeys(ours);
    await answerStrangers(project, { print: (await strangersOf(project))?.print ?? '', isTaken: true });
    await agreeAgain(project);
    expect((await proveAsAgent(project, { batch: 'slots' }, 'red')).passed).toBe(true);
    await write(project, 'src/slots.js', 'slots\n');
    await finishSlots(project);
    // The checklist of the stage is the one at work again.
    expect(await strangersOf(project)).toBeUndefined();
  });

  it('is taken on once, also when it is over', async () => {
    useKeys(undefined);
    const project = await start();
    await put(
      project,
      'stages/7.yaml',
      (await text(project, 'stages/0.yaml')).replace('stage: 0', 'stage: 7'),
    );
    const over = { schema: 1, stage: 7, status: 'signed', batches: [] };
    await put(project, 'state.json', JSON.stringify(over));
    useKeys(ours);
    const found = await strangersOf(project);
    expect(found).toMatchObject({ stages: [0, 1, 2, 3, 4, 5, 6, 7], checklist: true });
    await answerStrangers(project, { print: found?.print ?? '', isTaken: true });
    expect(await strangersOf(project)).toBeUndefined();
    expect(await readState(project)).toMatchObject({ stage: 7, status: 'signed' });
  });

  it('knows what the agent wrote for the batch that is open again, and no other file', async () => {
    const project = await taken();
    const place = { batch: 'slots' };
    await write(project, change, said({ Supersedes: 'ADR-0002', Reopens: '`slots`' }));
    await accept(project);
    await runBatches(project, ['slots'], inBatch);
    expect(await readState(project)).toMatchObject({
      batches: [{}, { id: 'slots', status: 'in-progress' }, {}, {}],
    });
    const strays = async (at: Parameters<typeof gateOf>[1] = place) => (await gateOf(project, at)).strays;
    // Neither the specifications, nor the tests of another batch.
    for (const path of ['docs/specs.md', testOf('base')]) {
      const before = await readFile(join(project.root, path), 'utf8');
      await write(project, path, 'slots, base, another\n');
      await claim(project, path);
      expect(await strays(), path).toEqual([path]);
      await write(project, path, before);
    }
    await write(project, testOf('slots'), 'time zones');
    expect((await proveAsAgent(project, place, 'red')).passed).toBe(true);
    expect(await strays()).toEqual([]);
    await write(project, 'src/slots.js', 'slots with time zones\n');
    await finishSlots(project);
    // Its tests stay the ones of this batch once it is over.
    expect(await strays({ stage: 4 })).toEqual([]);
    expect(await strangersOf(project)).toBeUndefined();
    // And nobody writes them again.
    await write(project, testOf('slots'), 'anything');
    await claim(project, testOf('slots'));
    expect(await strays({ stage: 4 })).toEqual([testOf('slots')]);
  });

  it('knows the tests of a batch that a decision adds', async () => {
    const project = await taken();
    await write(project, change, said({ Adds: '`zones`' }));
    await accept(project);
    await runBatches(project, ['zones'], inBatch);
    await write(project, testOf('zones'), 'zones');
    expect((await proveAsAgent(project, { batch: 'zones' }, 'red')).passed).toBe(true);
    expect((await gateOf(project, { batch: 'zones' })).strays).toEqual([]);
  });

  it('knows the tests of a batch that had none when the breakdown was signed, once they are red', async () => {
    useKeys(undefined);
    const project = await led('base', 'slots');
    await rm(join(project.root, 'tests/acceptance/booking'), { recursive: true });
    git(project, 'add', '-A');
    git(project, 'commit', '-qm', 'No test yet');
    await rm(file(project, reference));
    await noteStrays(project);
    useKeys(ours);
    await answerStrangers(project, { print: (await strangersOf(project))?.print ?? '', isTaken: true });
    await agreeAgain(project);
    await runBatches(project, ['booking'], inBatch);
    const place = { batch: 'booking' };
    const strays = async () => (await gateOf(project, place)).strays;
    await write(project, testOf('booking'), 'booking');
    expect((await proveAsAgent(project, place, 'red')).passed).toBe(true);
    expect(await strays()).toEqual([]);
    // Once the app has them, they are the ones that it knows.
    await waive(project, place, 'suite', 'Not for this one');
    await addWorkaround(project, {
      what: 'A version',
      files: ['src/base.js'],
      why: 'It breaks',
      remove: 'Take the next one',
      check: 'It is out',
    });
    const kept = JSON.parse(await text(project, reference));
    expect(Object.keys(kept.files)).toContain(testOf('booking'));
    await write(project, testOf('booking'), 'anything');
    await claim(project, testOf('booking'));
    expect(await strays()).toEqual([testOf('booking')]);
  });

  it('reads what the person took on among what they said here, where it came', async () => {
    const theirs = () => forged({ act: 'waive', place: stage, box: 'one', reason: 'Theirs' });
    const reason = async (project: Project) => {
      await answerStrangers(project, { print: (await strangersOf(project))?.print ?? '', isTaken: true });
      return (await gateOf(project, stage)).boxes.find(({ id }) => id === 'one')?.waiver?.reason;
    };
    const [before, after] = [await start(), await start()];
    await waive(before, stage, 'one', 'Ours');
    await add(before, theirs());
    expect(await reason(before)).toBe('Theirs');
    await waive(after, stage, 'two', 'Not for this one');
    await add(after, theirs());
    await waive(after, stage, 'one', 'Ours');
    expect(await reason(after)).toBe('Ours');
  });

  it('reads what the person took on in the order that they had it, wherever it is put since', async () => {
    const project = await start();
    const line = (reason: string) => forged({ act: 'waive', place: stage, box: 'one', reason });
    await waive(project, stage, 'two', 'Not for this one');
    const its = [line('The first one'), line('The last one')];
    for (const one of its) await add(project, one);
    await mark(project, 'one', 'waived');
    await answerStrangers(project, { print: (await strangersOf(project))?.print ?? '', isTaken: true });
    const reason = async () =>
      (await gateOf(project, stage)).boxes.find(({ id }) => id === 'one')?.waiver?.reason;
    expect(await reason()).toBe('The last one');
    const lines = (await text(project, 'person.jsonl')).trim().split('\n');
    const [first, last] = its.map((one) => JSON.stringify(one));
    const others = lines.filter((one) => one !== first && one !== last);
    for (const moved of [
      [last, first, ...others],
      [...others, last, first],
    ]) {
      await put(project, 'person.jsonl', `${moved.join('\n')}\n`);
      expect(await reason()).toBe('The last one');
    }
  });
});

describe('the proofs of a gate', () => {
  it('are taken again by the app, whatever wrote them', async () => {
    const project = await repository({ suite: tests([3, 1]), file: ready });
    await proveAsAgent(project, stage, 'suite');
    await proveAsAgent(project, stage, 'file');
    await forge(project, 'suite');
    const { open, print } = await gateOf(project, stage);
    expect(open).toBe(true);
    // Even without the look of the app at its boxes, it is not signed.
    await expect(sign(project, print)).rejects.toMatchObject({ code: 'unproven' });
    expect(await proveAgain(project, stage)).toEqual(['suite']);
    const [suite] = (await gateOf(project, stage)).boxes;
    expect(suite).toMatchObject({ status: 'empty', last: { reason: 'red-tests', count: { failures: 1 } } });
  });

  it('are read again when nothing runs, the signatures too', async () => {
    const project = await start('repository', [
      box('one'),
      box('two', { type: 'file', path: 'ready.md', contains: 'Never' }),
      box('three', { type: 'signature' }),
    ]);
    await proveAsAgent(project, stage, 'one');
    for (const id of ['two', 'three']) {
      await proveAsAgent(project, stage, id);
      const said = (await text(project, `proofs/raw/stages/0/${id}.yaml`))
        .replace('passed: false', 'passed: true')
        .replace(/reason: .*\n/, '')
        .replace(/files:[\s\S]*/, `files:\n  - ready.md\nreport: ${ready256}\n`);
      await put(project, `proofs/${id}-forged.yaml`, said);
      await mark(project, id, `ticked\n    proof: ${id}-forged`);
    }
    expect((await gateOf(project, stage)).missing).toEqual([]);
    expect(await proveAgain(project, stage)).toEqual(['two', 'three']);
    expect((await gateOf(project, stage)).missing).toEqual(['two', 'three']);
  });

  it('run once more, and no more than once', async () => {
    const count = `require('node:fs').appendFileSync('out/runs', 'x'); console.log('ok')`;
    const project = await repository({
      check: { type: 'command', command: [node, '-e', count], prints: 'ok' },
      score: {
        type: 'score',
        file: 'out/a.report.json',
        value: ['found'],
        atMost: 0,
        command: [
          node,
          '-e',
          `require('node:fs').appendFileSync('out/score', 'x'); require('node:fs').writeFileSync('out/a.report.json', '{"found":0}')`,
        ],
      },
      online: {
        type: 'command',
        command: [node, '-e', count.replaceAll('runs', 'online')],
        prints: 'ok',
      },
    });
    await mkdir(join(project.root, 'out'));
    const runs = (name: string) => readFile(join(project.root, 'out', name), 'utf8').catch(() => '');
    for (const id of ['check', 'score']) await proveAsAgent(project, stage, id);
    for (const name of ['runs', 'score']) expect(await runs(name)).toBe('x');
    // What the person let go is not run.
    await waive(project, stage, 'online', 'Not now');
    expect(await proveAgain(project, stage)).toEqual([]);
    for (const name of ['runs', 'score']) expect(await runs(name)).toBe('xx');
    const { print, boxes } = await gateOf(project, stage);
    expect(await proveAgain(project, stage)).toEqual([]);
    for (const name of ['runs', 'score']) expect(await runs(name)).toBe('xx');
    // What the person has on screen is what they sign.
    expect((await gateOf(project, stage)).print).toBe(print);
    await sign(project, print);
    // Signed as the lines are: written again by hand, it is of nobody.
    const [name] = (await readdir(file(project, 'proofs'))).filter(
      (one) => one === `${boxes[0]?.proof}.yaml`,
    );
    const written = await text(project, `proofs/${name}`);
    const changed = written.replace(/seconds: .*/, 'seconds: 42');
    expect(changed).not.toBe(written);
    await put(project, `proofs/${name}`, changed);
    await proveAgain(project, stage);
    expect(await runs('runs')).toBe('xxx');
    expect(await runs('online')).toBe('');
  });

  it('say that the app took them when it did, and nothing runs for a gate that is closed', async () => {
    const count = `require('node:fs').appendFileSync('out/runs', 'x'); console.log('ok')`;
    const project = await repository({
      check: { type: 'command', command: [node, '-e', count], prints: 'ok' },
      file: ready,
    });
    await mkdir(join(project.root, 'out'));
    for (const id of ['check', 'file']) await proveAsAgent(project, stage, id);
    const seen = async (id: string) => (await gateOf(project, stage)).boxes.find((one) => one.id === id);
    const name = `proofs/${(await seen('file'))?.proof}.yaml`;
    const bare = await text(project, name);
    await put(project, name, `${bare}signature: trust-me\n`);
    expect((await seen('file'))?.last?.signature).toBeUndefined();
    // What is only read is signed too: another proof written meanwhile is not one that the app has read.
    expect(await proveAgain(project, stage)).toEqual([]);
    expect((await seen('file'))?.last?.signature).toBeTruthy();
    await put(project, name, bare);
    const now = await gateOf(project, stage);
    expect(now.open).toBe(true);
    await expect(sign(project, now.print)).rejects.toMatchObject({ code: 'unproven' });
    // It is read before anything runs: what does not hold any more closes the gate, and the command has no reason to run.
    await writeFile(join(project.root, 'ready.md'), '');
    await put(project, name, bare.replace(/report: .*/, `report: ${createHash('sha256').digest('hex')}`));
    await proveAsAgent(project, stage, 'check');
    const runs = await readFile(join(project.root, 'out/runs'), 'utf8');
    expect((await gateOf(project, stage)).open).toBe(true);
    expect(await proveAgain(project, stage)).toEqual(['file']);
    expect(await readFile(join(project.root, 'out/runs'), 'utf8')).toBe(runs);
  });

  it('are not signed by a run that somebody stopped', async () => {
    const project = await repository({
      check: { type: 'command', command: [node, '-e', 'console.log(1)'], prints: '1' },
    });
    await proveAsAgent(project, stage, 'check');
    const { print } = await gateOf(project, stage);
    expect(await proveAgain(project, stage, { signal: AbortSignal.abort() })).toEqual([]);
    expect((await gateOf(project, stage)).print).toBe(print);
    await expect(sign(project, print)).rejects.toMatchObject({ code: 'unproven' });
  });

  it('are the ones that a batch ends with', async () => {
    const project = await developed();
    git(project, 'init', '-q');
    await writeFile(join(project.root, 'check.mjs'), 'console.log(0);\n');
    const agreed = { ...project, agreements: join((await start()).root, 'agreements.json') };
    const command = [node, 'check.mjs'];
    const projects = { [project.root]: { commands: [command] } };
    await writeFile(agreed.agreements, JSON.stringify(signList({ n: 1, projects }, 'agreements')));
    const boxes = [box('check', { type: 'command', command, prints: '1' })];
    await runBatches(agreed, ['base'], boxes);
    const batch = { batch: 'base' };
    await proveAsAgent(agreed, batch, 'check');
    await forge(agreed, 'check', batch, 'batches/base/batch.yaml');
    expect(await goOn(agreed, async () => boxes)).toEqual({});
    expect(await proveAgain(agreed, batch)).toEqual(['check']);
    expect((await gateOf(agreed, batch)).open).toBe(false);
    await writeFile(join(project.root, 'check.mjs'), 'console.log(1);\n');
    await proveAsAgent(agreed, batch, 'check');
    expect(await goOn(agreed, async () => boxes)).toEqual({});
    expect(await proveAgain(agreed, batch)).toEqual([]);
    expect(await goOn(agreed, async () => boxes)).toEqual({ finished: 'base' });
  });
});

it('leaves the files of a project as they were by hand', async () => {
  useKeys(undefined);
  const project = await start();
  await waive(project, stage, 'one', 'Not for this one');
  expect(await linesOf(project)).toEqual([
    {
      at: expect.any(String),
      by: 'the person',
      act: 'waive',
      place: stage,
      box: 'one',
      reason: 'Not for this one',
    },
  ]);
  expect(await strangersOf(project)).toBeUndefined();
});
