// A project taken as it is: the page they sign, then one change after the other, up to the batch that closes by itself.
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type Answer,
  isFree,
  note,
  openProject,
  type Project,
  proposeSmall,
  prove,
  readProgress,
  readState,
  useKeys,
  waitingIn,
} from '@dummy-proof/engine';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { messageOf } from '../electron/answers.ts';
import { checkEntering, type Say, Workspaces } from '../electron/workspaces.ts';
import { installation } from './installation.ts';
import { patience } from './patience.ts';

const packs = fileURLToPath(new URL('../../', import.meta.url));
const soon = { timeout: 20_000 * patience, interval: 50 };
// As a person types it: a backslash is for a shell, on every system.
const node = process.execPath.replaceAll('\\', '/');
/** Each of its runs is a real one, and there are many. */
const long = 60_000 * patience;

let work: string;
let root: string;
let workspaces: Workspaces;
let said: Parameters<Say>[1][];
let keys: ReturnType<typeof installation>;

const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const put = (path: string, text: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
/** A test is green once the code has the word that it asks for. */
const runner = `import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
const at = 'tests/acceptance/';
const names = existsSync(at) ? readdirSync(at, { recursive: true }).filter((one) => one.endsWith('.js')) : [];
const code = readFileSync('src/list.js', 'utf8');
const cases = names.map((name) => {
  const isGreen = code.includes(readFileSync(at + name, 'utf8').trim());
  return '<testcase name="works" classname="' + at + name.replaceAll('\\\\', '/') + '">' + (isGreen ? '' : '<failure/>') + '</testcase>';
});
writeFileSync('report.xml', '<testsuite>' + cases.join('') + '</testsuite>');
process.exitCode = cases.some((one) => one.includes('failure')) ? 1 : 0;
`;
const tests = { command: `"${node}" run-tests.mjs`, report: 'report.xml' };
const given = { name: 'Clinic', branch: 'main', documentsLanguage: 'en' };
const small = {
  name: 'sort-by-date',
  title: 'Sort the bookings by date',
  changes: 'The list has the first booking of the day at its top.',
  stays: 'The page of one booking.',
  tests: ['Somebody opens the list, and sees 8:00 before 9:00'],
  screens: false,
};

beforeEach(() => {
  work = realpathSync.native(mkdtempSync(join(tmpdir(), 'daily-')));
  root = join(work, 'clinic');
  mkdirSync(root);
  keys = installation();
  useKeys(keys);
  said = [];
  workspaces = new Workspaces(
    join(work, 'agreements.json'),
    { core: join(packs, 'pack-core'), packs: join(work, 'packs') },
    () => {},
  );
  workspaces.say = (_, message) => {
    said.push(message);
    return true;
  };
  git('init', '-q', '-b', 'main');
  for (const [name, value] of [
    ['user.name', 'Somebody'],
    ['user.email', 'somebody@example.com'],
    ['core.autocrlf', 'false'],
    ['commit.gpgsign', 'false'],
  ] as const)
    git('config', name, value);
  put('README.md', '# Clinic\n\nThe bookings of the clinic, for the people of the desk and the others.\n');
  put('.gitignore', 'report.xml\n');
  put('run-tests.mjs', runner);
  put('src/list.js', 'old\n');
  git('add', '-A');
  git('commit', '-qm', 'Before');
});
afterEach(() => {
  workspaces.leave(root);
  useKeys(undefined);
  // Windows keeps a folder as long as a program works in it.
  rmSync(work, { recursive: true, force: true, maxRetries: 20 });
});

/** What the agent does, from its own process that signs nothing: one turn. */
async function turn(project: Project, act: () => Promise<unknown>): Promise<void> {
  useKeys({ key: keys.key });
  try {
    await note(project, 'UserPromptSubmit');
    await act();
    await note(project, 'Stop');
  } finally {
    useKeys(keys);
  }
}
const entered = async (more: object = {}): Promise<Project> => {
  expect(await workspaces.enter(root, { ...given, tests, ...more })).toBe('kept');
  workspaces.hasAgent = () => true;
  const project = await openProject(root, { agreements: join(work, 'agreements.json') });
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  return project;
};
const answers = (): Answer[] => said.flatMap((one) => (Array.isArray(one) ? one : []));

it('enters a folder that has code by one signature, and writes nothing beside its state', async () => {
  expect(await workspaces.holds(root)).toMatchObject({ holds: 'code', files: 2 });
  expect(await workspaces.entry(root)).toMatchObject({ name: 'Clinic', branch: 'main', commits: 1 });
  expect(existsSync(join(root, '.dummy-proof'))).toBe(false);
  const project = await entered();
  // What they said yes to on the page is not asked again.
  expect(
    await waitingIn(project, { core: join(packs, 'pack-core'), packs: join(work, 'packs') }),
  ).toBeUndefined();
  expect(git('status', '--porcelain').trim().split('\n')).toEqual(['?? .dummy-proof/']);
  expect(await readProgress(root)).toMatchObject({ stage: 4, isAsIs: true, isIdle: true });
  expect(await workspaces.asked(root)).toMatchObject({ canWant: true, waiting: [], toSign: [] });
  expect((await workspaces.asked(root)).stageToSign).toBeUndefined();
  // Nobody asks the agent to lead a stage that is not theirs to lead.
  expect(await workspaces.firstLead(root)).toBeUndefined();
  // Once it is there, the page has nothing to say.
  expect(await workspaces.entry(root)).toBeUndefined();
  expect(await workspaces.enter(root, given)).toBe('there');
});

it('runs nothing that they did not say yes to, and goes on by itself when projects do', async () => {
  workspaces.goesAlone = true;
  expect(await workspaces.enter(root, { ...given, name: 'Clinic' })).toBe('kept');
  const project = await openProject(root, { agreements: join(work, 'agreements.json') });
  expect(await isFree(root)).toBe(true);
  const sheet = readFileSync(join(project.root, '.dummy-proof/project.yaml'), 'utf8');
  expect(sheet).not.toContain('testCommand');
});

it('writes nothing when a field cannot be what they typed', async () => {
  const wrong = { ...given, tests: { command: 'npm test', report: '../elsewhere.xml' } };
  expect(await workspaces.enter(root, wrong)).toBe('damaged');
  expect(existsSync(join(root, '.dummy-proof'))).toBe(false);
  for (const one of [undefined, {}, { ...given, name: 7 }, { ...given, tests: { command: 'npm test' } }])
    expect(() => checkEntering(one)).toThrow('Not a text');
  expect(checkEntering({ ...given, other: 'not taken' })).toEqual(given);
});

it(
  'says to the agent what they want changed, and starts what they accept',
  async () => {
    const project = await entered({ words: 'The list is in no order' });
    await vi.waitFor(() => expect(said).toHaveLength(1), soon);
    expect(answers()).toEqual([expect.objectContaining({ want: { words: 'The list is in no order' } })]);
    await turn(project, () => proposeSmall(project, small));
    const seen = await workspaces.small(root);
    expect(await workspaces.asked(root)).toMatchObject({ toStart: { title: small.title } });
    expect((await workspaces.asked(root)).canWant).toBeUndefined();
    // Another one than the one that they had in front of them does not start.
    expect(await workspaces.acceptSmall(root, 'another')).toBe('changed');
    expect(await workspaces.acceptSmall(root, seen?.print ?? '')).toBe('kept');
    await vi.waitFor(() => expect(said).toHaveLength(2), soon);
    const id = (await readState(project)).batch ?? '';
    expect(id).toMatch(/sort-by-date$/);
    expect(await readProgress(root)).toMatchObject({ stage: 4, small: { title: small.title } });
    expect(await workspaces.checklist(root)).toMatchObject({ batch: { id }, small: { title: small.title } });
    // A session that starts in the middle of it is led to it.
    await note(project, 'SessionStart', { source: 'startup' });
    expect(await workspaces.firstLead(root)).toMatchObject({ skill: 'small' });

    await turn(project, async () => {
      put(`tests/acceptance/${id}/sorts.js`, 'by-date');
      expect(await prove(project, { batch: id }, 'acceptance-red')).toMatchObject({ passed: true });
      put('src/list.js', 'by-date\n');
      for (const box of ['acceptance-tests', 'full-suite', 'secrets'])
        expect(await prove(project, { batch: id }, box), box).toMatchObject({ passed: true });
      git('add', '-A');
      git('commit', '-qm', `fix: ${id}`);
      expect(await prove(project, { batch: id }, 'commit')).toMatchObject({ passed: true });
      // All is proven, and the agent still speaks: they are told that it closes by itself, and when.
      useKeys(keys);
      expect((await workspaces.asked(root)).closing).toEqual({ batch: small.title, when: 'later' });
    });
    await vi.waitFor(async () => expect((await readState(project)).batches[0]?.status).toBe('done'), soon);
    const asked = await workspaces.asked(root);
    expect(asked.closing).toBeUndefined();
    expect(asked.canWant).toBe(true);
    const [done] = await workspaces.smallBatches(root);
    expect(done).toMatchObject({
      title: small.title,
      status: 'done',
      isReviewed: false,
      isSinceDelivery: false,
    });
    // Nobody leads the stage between two changes: the app runs what it asks for, and the person signs what they see of it.
    expect(await workspaces.checklist(root)).toMatchObject({ open: false, isDaily: true });
    // The app still reads what has just closed: they press once, and it waits for its turn.
    await note(project, 'UserPromptSubmit');
    expect(await workspaces.prepareDelivery(root)).toBe('agent');
    await note(project, 'Stop');
    // A second look starts as soon as the first one ends.
    const looks: Map<string, unknown> = Reflect.get(workspaces, 'atRead');
    const look = (then: () => void) => {
      const done = new Promise((later) => setTimeout(later, 100)).then(then);
      looks.set(root, { stop: new AbortController(), hasRead: false, done });
    };
    look(() => look(() => looks.delete(root)));
    expect(await workspaces.prepareDelivery(root)).toBe('kept');
    const ready = await vi.waitFor(async () => {
      const gate = await workspaces.checklist(root);
      expect(gate).toMatchObject({ open: true });
      expect(gate?.beingRead).toBeUndefined();
      return gate;
    }, soon);
    // A project that is led one change after the other has no list of decisions to choose from.
    expect(await workspaces.records(root, [])).toMatchObject({ batches: [] });
    expect(await workspaces.sign(root, ready?.print ?? '')).toBe('signed');
    expect((await readState(project)).stage).toBe(5);
    expect(await workspaces.prepareDelivery(root)).toBe('changed');
  },
  long,
);

it(
  'says that a batch closes by itself while the app runs its proofs once more',
  async () => {
    const project = await entered();
    const running = join(work, 'runs-slow');
    put(
      'run-tests.mjs',
      `${runner}if (existsSync(${JSON.stringify(running)})) await new Promise((done) => setTimeout(done, 1500));\n`,
    );
    await turn(project, () => proposeSmall(project, small));
    await workspaces.acceptSmall(root, (await workspaces.small(root))?.print ?? '');
    const id = (await readState(project)).batch ?? '';
    await turn(project, async () => {
      put(`tests/acceptance/${id}/sorts.js`, 'by-date');
      await prove(project, { batch: id }, 'acceptance-red');
      put('src/list.js', 'by-date\n');
      for (const box of ['acceptance-tests', 'full-suite', 'secrets'])
        await prove(project, { batch: id }, box);
      git('add', '-A');
      git('commit', '-qm', `fix: ${id}`);
      await prove(project, { batch: id }, 'commit');
      writeFileSync(running, '');
    });
    await vi.waitFor(
      async () => expect((await workspaces.asked(root)).closing).toEqual({ batch: small.title, when: 'now' }),
      soon,
    );
    await vi.waitFor(async () => expect((await workspaces.asked(root)).closing).toBeUndefined(), soon);
    expect((await readState(project)).batches[0]?.status).toBe('done');
  },
  long,
);

it('gives up a change with its files, never under an agent at work', async () => {
  const project = await entered();
  await turn(project, () => proposeSmall(project, small));
  await workspaces.acceptSmall(root, (await workspaces.small(root))?.print ?? '');
  const id = (await readState(project)).batch ?? '';
  await note(project, 'UserPromptSubmit');
  put('src/list.js', 'half\n');
  expect(await workspaces.dropSmall(root, id)).toBe('agent');
  await note(project, 'Stop');
  expect(await workspaces.reviewSmall(root, id)).toBe('kept');
  await vi.waitFor(() => expect(answers().at(-1)).toMatchObject({ toReview: { batch: id } }), soon);
  // What they have just asked for is work too.
  expect(await workspaces.dropSmall(root, id)).toBe('agent');
  await turn(project, async () => {});
  expect(await workspaces.dropSmall(root, id)).toBe('kept');
  expect(readFileSync(join(root, 'src/list.js'), 'utf8')).toBe('old\n');
  expect((await readState(project)).batches[0]?.status).toBe('dropped');
  await vi.waitFor(() => expect(answers().at(-1)).toMatchObject({ smallDropped: { id } }), soon);
});

it('goes back through every stage when they want it, with the agent to lead', async () => {
  const project = await entered();
  expect(await workspaces.catchUp(root)).toBe('kept');
  expect((await readState(project)).stage).toBe(0);
  await vi.waitFor(() => expect(said.at(-1)).toEqual({ skill: 'kickoff' }), soon);
  expect((await workspaces.asked(root)).canWant).toBeUndefined();
});

it('says each of these things in the language of the person, and never as theirs what they have not done', () => {
  const path = 'docs/changes/2026-12-29-sort.md';
  const all: Answer[] = [
    { id: 'a', want: { words: 'Sort it' } },
    { id: 'b', small: { id: 'x', title: 'Sort', path } },
    { id: 'c', small: { id: 'x', title: 'Sort', path }, isTaken: true },
    { id: 'd', smallLeft: { title: 'Sort' } },
    { id: 'e', smallLeft: { title: 'Sort', words: 'By name' } },
    { id: 'f', toReview: { batch: 'x' } },
    { id: 'g', smallDropped: { id: 'x', title: 'Sort' } },
  ] as unknown as Answer[];
  const lines = (language: 'en' | 'fr') => all.map((one) => messageOf({ language, answer: '' }, [one]));
  const [en, fr] = [lines('en'), lines('fr')];
  expect(en[0]).toBe('I want this changed: Sort it\nPropose it as a small batch, with the skill "small".');
  expect(en[1]).toContain('I accept');
  expect(en[2]).toContain('Nobody has refused');
  expect(en[4]).toContain('By name');
  expect(fr[2]).toContain("Personne n'a refusé");
  expect(fr[6]).toContain("J'abandonne");
  expect(new Set([...en, ...fr]).size).toBe(14);
});
