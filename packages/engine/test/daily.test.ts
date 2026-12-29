import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  adoptionOf,
  advance,
  closedIn,
  EngineError,
  gateOf,
  isDaily,
  type Pending,
  type Project,
  packsOf,
  pendingOf,
  proposeSmall,
  prove,
  readPack,
  readState,
  refusalToStop,
  refusalToWrite,
  setScreens,
  smallBatchesOf,
  smallProposed,
  startBatch,
  untold,
  useKeys,
  whereOf,
  writableNow,
} from '@dummy-proof/engine';
import {
  acceptSmall,
  askForReview,
  catchUp,
  deliveryOf,
  dropSmall,
  enterProject,
  entryOf,
  goOn,
  leaveSmall,
  makeDelivery,
  sign,
  startPace,
  takeNext,
  wantChange,
} from '@dummy-proof/engine/person';
import { describe, expect, it, onTestFinished } from 'vitest';
import { at, boxes, developed, next, runner, write } from './helpers/developed.ts';
import { installation } from './helpers/keys.ts';
import { box, file, folder, put, text } from './helpers/project.ts';
import { agreeTo, git, node } from './helpers/repository.ts';

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
const sources = { core, packs: '' };
const testCommand = [node, 'run-tests.mjs'];
const checklist = async () => (await readPack(core)).stages[4] ?? [];
const small = {
  name: 'sort-by-date',
  title: 'Sort the bookings by date',
  changes: 'The list has the first booking of the day at its top.',
  stays: 'The page of one booking.',
  tests: ['Somebody opens the list, and sees 8:00 before 9:00'],
  screens: false,
};

async function committed(its: Record<string, string>): Promise<string> {
  const root = await folder();
  const project = { root } as Project;
  git(project, 'init', '-q', '-b', 'main');
  for (const one of ['core.excludesFile=/dev/null', 'maintenance.auto=false', 'core.autocrlf=false'])
    git(project, 'config', ...(one.split('=') as [string, string]));
  for (const [path, words] of Object.entries(its)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), words);
  }
  git(project, 'add', '-A');
  git(project, 'commit', '-qm', 'Before');
  return root;
}
const before = {
  'README.md':
    '# Clinic\n\nThe bookings of the clinic, for the people of the desk and for the ones who come to it.\n',
  '.gitignore': 'report.xml\n',
  'src/old.js': 'old\n',
  'docs/usage.md': 'How to use it\n',
};

/** A project that the person took as it is. `runs`: it had what runs its tests. */
async function entered(runs = true, more: Record<string, string> = {}): Promise<Project> {
  const root = await committed({ ...before, ...(runs ? { 'run-tests.mjs': runner } : {}), ...more });
  const given = {
    name: 'Clinic',
    branch: 'main',
    ...(runs ? { testCommand, testReport: 'report.xml' } : {}),
  };
  const project = await enterProject(root, await checklist(), given);
  return agreeTo(project, testCommand);
}
const idOf = async (project: Project) => (await smallProposed(project))?.id ?? '';
/** The agent proposes a small batch, and the person says yes. */
async function started(project: Project, given: object = {}): Promise<string> {
  await proposeSmall(project, { ...small, ...given });
  const { print = '' } = (await smallProposed(project)) ?? {};
  return acceptSmall(project, sources, print);
}
const boxesOf = async (project: Project, batch: string) =>
  (await gateOf(project, { batch })).boxes.map(({ id }) => id);
const passes = async (project: Project, batch: string, ...ids: string[]) => {
  for (const id of ids) expect(await prove(project, { batch }, id), id).toMatchObject({ passed: true });
};
const commit = (project: Project, words: string) => {
  git(project, 'add', '-A');
  git(project, 'commit', '-qm', words);
};
/** What the agent does of a small batch, to its end. */
async function done(project: Project, batch: string): Promise<void> {
  await write(project, `tests/acceptance/${batch}/works.js`, 'new');
  await passes(project, batch, 'acceptance-red');
  await write(project, `src/${batch}.js`, 'new\n');
  await passes(project, batch, 'acceptance-tests', 'full-suite', 'secrets');
  commit(project, `feat: ${batch}`);
  await passes(project, batch, 'commit');
  expect(await goOn(project, next)).toMatchObject({ finished: batch });
}

describe('a folder that has code, for who wants to work in it at once', () => {
  it('fills the page with what its repository says', async () => {
    const root = await committed({
      ...before,
      LICENSE: await readFile(join(core, 'licenses/Apache-2.0.txt'), 'utf8'),
      'CLAUDE.md': 'Be kind.\nTest it.\n',
      'package.json': '{}\n',
      'tsconfig.json': '{}\n',
    });
    expect(await entryOf(root, sources)).toEqual({
      files: 3,
      commits: 1,
      name: 'Clinic',
      nameFrom: 'readme',
      branch: 'main',
      license: 'Apache-2.0',
      instructions: [{ path: 'CLAUDE.md', lines: 2, text: 'Be kind.\nTest it.\n' }],
      documentsLanguage: 'en',
      isLanguageRead: true,
      tests: {
        command: ['npm', 'test'],
        report: 'var/junit.xml',
        pack: 'web-typescript',
        known: ['package.json', 'tsconfig.json'],
      },
    });
    const bare = await committed({ 'a.js': 'a\n' });
    const its = await entryOf(bare, sources);
    expect(its).toMatchObject({ nameFrom: 'folder', instructions: [], documentsLanguage: 'en' });
    expect(its).toMatchObject({ isLanguageRead: false });
    expect(its).not.toHaveProperty('tests');
    const french =
      'Les rendez-vous de la clinique, pour les gens du bureau et pour ceux qui y viennent avec une question.';
    expect(await entryOf(await committed({ 'a.js': 'a\n', 'README.md': french }), sources)).toMatchObject({
      documentsLanguage: 'fr',
      nameFrom: 'folder',
    });
    expect(await entryOf(await committed({ 'README.md': '# Clinic\n' }), sources)).toBeUndefined();
  });

  it('is at the development after one signature, and nothing is written out of the folder of the engine', async () => {
    const project = await entered();
    expect(await readState(project)).toMatchObject({ stage: 4, status: 'open', batches: [] });
    const changed = git(project, 'status', '--porcelain', '-uall').trim().split('\n');
    expect(changed.length).toBeGreaterThan(0);
    expect(changed.filter((line) => !line.startsWith('?? .dummy-proof/'))).toEqual([]);
    expect(await adoptionOf(project)).toMatchObject({ files: 2 });
    expect(await isDaily(project, await readState(project))).toBe(true);
    // The stages before it are taken as they are: none of them is said to be done.
    expect(await closedIn(project)).toEqual(
      [0, 1, 2, 3].map((stage) => expect.objectContaining({ stage, isAsIs: true })),
    );
    for (const one of await closedIn(project)) expect(one).toMatchObject({ isSigned: false });
    expect(await whereOf(project)).toMatchObject({ for: 'change' });
    expect(await refusalToStop(project)).toBeUndefined();
  });

  it('keeps nothing when a field cannot be so, or when it is not for this page', async () => {
    const root = await committed(before);
    for (const given of [{ testCommand: 'npm test' }, { deployCommand: ['sh', 'x'] }, { name: '' }])
      await expect(enterProject(root, await checklist(), given)).rejects.toMatchObject({ code: 'damaged' });
    await expect(readFile(join(root, '.dummy-proof/project.yaml'), 'utf8')).rejects.toThrow();
    await expect(
      enterProject(await committed({ 'README.md': '# A\n' }), await checklist(), {}),
    ).rejects.toMatchObject({ code: 'unknown' });
  });

  it('is not taken as it is because a file says so', async () => {
    useKeys(installation());
    onTestFinished(() => useKeys(undefined));
    const project = await developed();
    const line = { at: '2027-01-04T09:00:00.000Z', by: 'the person', act: 'enter', commit: 'a', files: 9 };
    await put(project, 'person.jsonl', `${await text(project, 'person.jsonl')}${JSON.stringify(line)}\n`);
    expect(await isDaily(project, await readState(project))).toBe(false);
    expect(await adoptionOf(project)).toBeUndefined();
  });

  it('can be led through every stage later, and keeps the small batches that are done', async () => {
    const project = await entered();
    const batch = await started(project);
    await expect(catchUp(project, sources)).rejects.toMatchObject({ code: 'too-soon' });
    await done(project, batch);
    await catchUp(project, sources);
    expect(await readState(project)).toMatchObject({
      stage: 0,
      status: 'open',
      batches: [{ id: batch, status: 'done' }],
    });
    expect((await gateOf(project, { stage: 0 })).boxes.length).toBeGreaterThan(3);
    expect(await closedIn(project)).toEqual([]);
    expect(await smallBatchesOf(project)).toMatchObject([{ id: batch, status: 'done' }]);
    expect(await refusalToWrite(project, 'src/old.js')).toContain('stage 0');
    await expect(catchUp(project, sources)).rejects.toMatchObject({ code: 'not-at-work' });
  });
});

describe('a small batch', () => {
  it('has its tests written by an agent that signs nothing, and they are not files out of their stage', async () => {
    const app = installation();
    useKeys(app);
    onTestFinished(() => useKeys(undefined));
    const project = await entered();
    const batch = await started(project);
    const test = `tests/acceptance/${batch}/works.js`;
    useKeys({ key: app.key });
    await write(project, test, 'new');
    await passes(project, batch, 'acceptance-red');
    await write(project, `src/${batch}.js`, 'new\n');
    await passes(project, batch, 'acceptance-tests', 'full-suite', 'secrets');
    commit(project, `feat: ${batch}`);
    await passes(project, batch, 'commit');
    useKeys(app);
    expect(await gateOf(project, { batch })).toMatchObject({ open: true, strays: [] });
    // Changed once they were seen red, they are what nobody let change.
    await write(project, test, '');
    expect((await gateOf(project, { batch })).strays).toEqual([test]);
  });

  it('starts from a sentence and a yes, and no code is written before', async () => {
    const project = await entered();
    expect(await refusalToWrite(project, 'src/old.js')).toContain('small_batch');
    await wantChange(project, 'Sort the bookings by date');
    expect(await untold(project)).toMatchObject([{ want: { words: 'Sort the bookings by date' } }]);
    // They wait for its proposal: the agent does not stop there.
    await proposeSmall(project, small);
    const [waits] = (await pendingOf(project)) as Extract<Pending, { small: unknown }>[];
    expect(waits?.small.title).toBe(small.title);
    expect(waits?.small.id).toMatch(/^\d{4}-\d\d-\d\d-sort-by-date$/);
    expect(await refusalToWrite(project, 'src/old.js')).toContain('no batch is at work');
    const { print = '', id = '' } = (await smallProposed(project)) ?? {};
    await proposeSmall(project, { ...small, title: 'Another one' });
    await expect(acceptSmall(project, sources, print)).rejects.toMatchObject({ code: 'changed' });
    await proposeSmall(project, small);
    expect(await acceptSmall(project, sources, (await smallProposed(project))?.print ?? '')).toBe(id);
    expect(await pendingOf(project)).toEqual([]);
    expect(await readState(project)).toMatchObject({ stage: 4, batches: [{ id, status: 'in-progress' }] });
    const sheet = await readFile(join(project.root, `docs/changes/${id}.md`), 'utf8');
    for (const words of [small.title, small.changes, small.stays, small.tests[0] ?? ''])
      expect(sheet).toContain(words);
    // What the person accepted does not change. The documents of the project can, like its code.
    expect(await refusalToWrite(project, `docs/changes/${id}.md`)).toBeDefined();
    expect(await writableNow(project)).toContain('docs');
    expect(await refusalToWrite(project, 'src/old.js')).toContain('were not seen red yet');
    await write(project, `tests/acceptance/${id}/works.js`, 'new');
    await passes(project, id, 'acceptance-red');
    expect(await refusalToWrite(project, 'src/old.js')).toBeUndefined();
  });

  it('has five boxes, six when a screen changes, and does not open without a test that was seen red', async () => {
    const project = await entered();
    const batch = await started(project);
    const five = ['acceptance-red', 'acceptance-tests', 'full-suite', 'secrets', 'commit'];
    expect((await boxesOf(project, batch)).sort()).toEqual([...five].sort());
    await write(project, `tests/acceptance/${batch}/works.js`, 'new');
    await write(project, `src/${batch}.js`, 'new\n');
    expect(await prove(project, { batch }, 'acceptance-red')).toMatchObject({ passed: false });
    expect((await gateOf(project, { batch })).open).toBe(false);
    // Said later than on its sheet, it counts too.
    await setScreens(project, [{ name: 'List', address: 'http://localhost:3000/' }] as never).catch(() => {});
    const other = await entered();
    expect(await boxesOf(other, await started(other, { screens: true }))).toEqual(
      expect.arrayContaining([...five, 'screens']),
    );
    expect(await boxesOf(other, await idOfFirst(other))).toHaveLength(6);
  });

  it('is done in one commit, and the next one waits for a sentence', async () => {
    const project = await entered();
    const batch = await started(project);
    await done(project, batch);
    expect(await readState(project)).toMatchObject({ stage: 4, batches: [{ id: batch, status: 'done' }] });
    expect(await whereOf(project)).toMatchObject({ for: 'change' });
    expect(await smallBatchesOf(project)).toMatchObject([
      { id: batch, title: small.title, status: 'done', isReviewed: false, isSinceDelivery: false },
    ]);
    expect((await smallBatchesOf(project))[0]).toMatchObject({ commit: expect.stringMatching(/^\w{40}$/) });
    // Its gate stays the one that it had.
    expect(await boxesOf(project, batch)).toHaveLength(5);
    expect(await refusalToWrite(project, 'src/old.js')).toContain('small_batch');
  });

  it.each([
    ['more than five files', { files: 6, lines: 6 }, 6, 'x\n', {}],
    ['more than two hundred lines', { files: 1, lines: 201 }, 1, 'x\n'.repeat(201), {}],
    ['a file of what it installs', { files: 0, lines: 0 }, 0, '', { 'composer.json': '{}\n' }],
  ])(
    'has the gate of any batch with %s, and the agent can do nothing about it',
    async (_, size, count, words, more) => {
      const project = await entered();
      const batch = await started(project);
      await write(project, `tests/acceptance/${batch}/works.js`, 'new');
      await passes(project, batch, 'acceptance-red');
      const names = Array.from({ length: count }, (_, i) => `src/file-${i}.js`);
      for (const name of names) await write(project, name, words);
      for (const [name, its] of Object.entries(more)) await write(project, name, its);
      const whole = [...(await checklistOf(project))].sort();
      expect((await boxesOf(project, batch)).sort()).toEqual(whole);
      expect((await gateOf(project, { batch })).small).toMatchObject({
        grown: { ...size, dependencies: Object.keys(more) },
        past: { files: 5, lines: 200 },
      });
      // What is taken out of it once it was seen does not make it small again.
      await prove(project, { batch }, 'full-suite');
      for (const name of [...names, ...Object.keys(more)]) await rm(join(project.root, name));
      expect((await boxesOf(project, batch)).sort()).toEqual(whole);
    },
  );

  it('counts neither its tests nor its documents, and five files are not too many', async () => {
    const project = await entered(true, { 'package.json': '{}\n' });
    const batch = await started(project);
    for (let i = 0; i < 9; i++) await write(project, `tests/acceptance/${batch}/${i}.js`, 'new\n'.repeat(90));
    await write(project, 'docs/usage.md', 'Word\n'.repeat(500));
    for (let i = 0; i < 5; i++) await write(project, `src/file-${i}.js`, 'x\n'.repeat(40));
    const { small: seen } = await gateOf(project, { batch });
    expect(seen).toMatchObject({ size: { files: 5, lines: 200, dependencies: [] } });
    expect(seen).not.toHaveProperty('grown');
  });

  it('gives a suite to a project that had none, and the next one cannot have less', async () => {
    const project = await entered(false);
    const first = await started(project);
    expect(await refusalToWrite(project, 'run-tests.mjs')).toContain('were not seen red yet');
    // What comes around the code can be written before it.
    await write(project, 'run-tests.mjs', runner);
    await put(
      project,
      'project.yaml',
      `${await text(project, 'project.yaml')}\n`.replace(
        /^tests:.*$/m,
        `tests:\n  command: ${JSON.stringify(testCommand)}\n  report: report.xml`,
      ),
    );
    await done(project, first);
    expect((await smallBatchesOf(project))[0]?.suite).toMatchObject({ tests: 1 });
    const second = await started(project, { name: 'another' });
    await write(project, `tests/acceptance/${second}/works.js`, 'new');
    await passes(project, second, 'acceptance-red');
    await write(project, `src/${second}.js`, 'new\n');
    await rm(join(project.root, `tests/acceptance/${first}`), { recursive: true });
    await rm(join(project.root, `tests/acceptance/${second}`), { recursive: true });
    expect(await prove(project, { batch: second }, 'full-suite')).toMatchObject({ passed: false });
  });

  it('stops at a decision that was accepted: the question is asked, and nothing starts', async () => {
    const project = await developed('base', 'slots', 'booking', 'notes');
    const question = {
      text: 'The record says one person for one slot. Change that decision?',
      options: ['Change it', 'Leave it'],
      recommended: 'Leave it',
      why: 'The rest is built on it',
      language: 'en',
    };
    const against = { record: 'docs/adr/0002-slots.md', question };
    expect(await proposeSmall(project, { ...small, against })).toEqual({
      asked: expect.stringMatching(/^q-/),
    });
    expect(await smallProposed(project)).toBeUndefined();
    expect(await pendingOf(project)).toMatchObject([{ question: { text: question.text } }]);
    await expect(
      proposeSmall(project, { ...small, against: { record: 'docs/adr/0099-x.md', question } }),
    ).rejects.toMatchObject({ code: 'unknown' });
  });

  it('is not proposed before there is code, nor beside a batch that is at work', async () => {
    const project = await developed();
    await startBatch(project, 'base', boxes);
    await expect(proposeSmall(project, small)).rejects.toMatchObject({ code: 'too-soon' });
    const other = await developed();
    await at(other, 3);
    await expect(proposeSmall(other, small)).rejects.toMatchObject({ code: 'not-at-work' });
    await expect(wantChange(other, 'Now')).rejects.toMatchObject({ code: 'not-at-work' });
  });

  it.each([
    [{ title: '' }],
    [{ title: 'Two\nlines' }],
    [{ tests: [] }],
    [{ tests: ['1', '2', '3', '4', '5', '6'] }],
    [{ screens: 'no' }],
    [{ name: '../out' }],
  ])('is one change that is said whole: %j is not', async (wrong) => {
    const project = await entered();
    await expect(proposeSmall(project, { ...small, ...wrong })).rejects.toBeInstanceOf(EngineError);
    expect(await smallProposed(project)).toBeUndefined();
  });

  it('is left, or corrected in a sentence', async () => {
    const project = await entered();
    await proposeSmall(project, small);
    const { print = '' } = (await smallProposed(project)) ?? {};
    await leaveSmall(project, print, 'The last one first');
    expect(await smallProposed(project)).toBeUndefined();
    expect(await untold(project)).toMatchObject([
      { smallLeft: { title: small.title, words: 'The last one first' } },
    ]);
    await proposeSmall(project, small);
    await leaveSmall(project, (await smallProposed(project))?.print ?? '');
    expect((await untold(project)).at(-1)).toMatchObject({ smallLeft: { title: small.title } });
    expect(await readState(project)).toMatchObject({ batches: [] });
  });

  it('is reviewed when the person asks for it', async () => {
    const project = await entered();
    const batch = await started(project);
    await askForReview(project, batch);
    expect(await boxesOf(project, batch)).toContain('quality');
    expect(await boxesOf(project, batch)).toHaveLength(6);
    expect((await untold(project)).at(-1)).toMatchObject({ toReview: { batch } });
  });

  it('is given up, and the files are as they were', async () => {
    const project = await entered();
    commit(project, 'The state');
    const batch = await started(project);
    await write(project, `tests/acceptance/${batch}/works.js`, 'new');
    await passes(project, batch, 'acceptance-red');
    await write(project, 'src/old.js', 'changed\n');
    await dropSmall(project, batch);
    expect(await readFile(join(project.root, 'src/old.js'), 'utf8')).toBe('old\n');
    expect(await readState(project)).toMatchObject({ batches: [{ id: batch, status: 'dropped' }] });
    expect(git(project, 'stash', 'list')).toContain(`dummy-proof: ${batch}`);
    expect(await whereOf(project)).toMatchObject({ for: 'change' });
    expect((await gateOf(project, { stage: 4 })).strays).toEqual([]);
    // Another one can start.
    await done(project, await started(project));
  });

  it('starts by itself in a project that does not wait for the person', async () => {
    useKeys(installation());
    onTestFinished(() => useKeys(undefined));
    const project = await entered();
    await startPace(project);
    await proposeSmall(project, small);
    const id = await idOf(project);
    expect(await takeNext(project, sources)).toBe('small');
    expect(await readState(project)).toMatchObject({ batches: [{ id, status: 'in-progress' }] });
    expect((await untold(project)).at(-1)).toMatchObject({ small: { id }, isTaken: true });
  });
});

async function idOfFirst(project: Project): Promise<string> {
  return (await readState(project)).batches[0]?.id ?? '';
}
const checklistOf = async (project: Project) => (await packsOf(project, sources)).batch.map(({ id }) => id);

/** The person signs the stage, and goes to the next one, whose gate has one box. */
async function pass(project: Project, stage: number, ids: string[]): Promise<void> {
  for (const id of ids) expect(await prove(project, { stage }, id), id).toMatchObject({ passed: true });
  commit(project, `The stage ${stage}`);
  await sign(project, (await gateOf(project, { stage })).print);
  await advance(project, [box('ready', { type: 'file', path: 'README.md' })]);
}

describe('a small batch of a project that is delivered', () => {
  const made = { at: '2027-02-01T09:00:00.000Z', product: '1.2.3', packs: [], brief: false };

  it('leaves the signed record as it is, and is on the list of what came since', async () => {
    const project = await entered();
    const first = await started(project);
    await done(project, first);
    await pass(project, 4, ['batches', 'full-suite']);
    await makeDelivery(project, made, async () => Buffer.from('%PDF-1.7'));
    const page = () => readFile(file(project, 'delivery/index.html'), 'utf8');
    const signed = await page();
    expect(signed).toContain('nobody led it through the stages 0 to 3');
    expect(signed).toContain('No other agent reviewed it.');
    await pass(project, 5, ['ready']);
    const second = await started(project, { name: 'later' });
    expect(await refusalToWrite(project, `tests/acceptance/${second}/works.js`)).toBeUndefined();
    await done(project, second);
    expect(await readState(project)).toMatchObject({ stage: 6 });
    expect(await page()).toBe(signed);
    expect(await smallBatchesOf(project)).toMatchObject([
      { id: second, isSinceDelivery: true },
      { id: first, isSinceDelivery: false },
    ]);
  });

  it('is said for what it is in the delivery record', async () => {
    const project = await entered();
    await done(project, await started(project));
    const { before, batches } = await deliveryOf(project, made);
    expect(before).toMatchObject({ files: 2, isAsIs: true });
    expect(batches).toMatchObject([{ title: small.title, isSmall: true }]);
    expect(batches[0]).not.toHaveProperty('isReviewed');
  });
});
