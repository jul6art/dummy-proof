// A project that does not wait for the person: the app goes on with what the agent recommends, once it has ended its turn.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type Answer,
  ask,
  createProject,
  EngineError,
  note,
  openProject,
  type Project,
  prove,
  type Question,
  readPack,
  readState,
  rulingsOf,
  useKeys,
} from '@dummy-proof/engine';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { checkLate, checkWanted, type Say, Workspaces } from '../electron/workspaces.ts';
import { installation } from './installation.ts';
import { patience } from './patience.ts';

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
const soon = { timeout: 15_000 * patience, interval: 50 };

let work: string;
let root: string;
let workspaces: Workspaces;
let said: Parameters<Say>[1][];
let keys: ReturnType<typeof installation>;

beforeEach(() => {
  work = realpathSync.native(mkdtempSync(join(tmpdir(), 'alone-')));
  root = join(work, 'clinic');
  mkdirSync(root);
  keys = installation();
  useKeys(keys);
  said = [];
  workspaces = new Workspaces(join(work, 'agreements.json'), { core, packs: join(work, 'packs') }, () => {});
  workspaces.goesAlone = true;
  workspaces.say = (_, message) => {
    said.push(message);
    return true;
  };
});
afterEach(() => {
  workspaces.leave(root);
  useKeys(undefined);
  // Windows keeps a folder as long as a program works in it.
  rmSync(work, { recursive: true, force: true, maxRetries: 20 });
});

const question = (field: string, options: string[]) =>
  ({ text: `${field}?`, options, recommended: options[0], why: 'The brief says so', field }) as Question;
const questions = [
  question('purpose', ['internal', 'learn']),
  question('license', ['MIT', 'own']),
  question('visibility', ['public', 'private']),
  question('conversation', ['fr', 'en']),
  question('documentsLanguage', ['fr', 'en']),
  question('codeLanguage', ['en', 'fr']),
  question('interfaceLanguages', ['fr', 'en']),
  question('push', ['on-request', 'never']),
];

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
const begun = async (): Promise<Project> => {
  await workspaces.begin(root, [{ from: 'Typed', text: 'A tool for clinics' }]);
  workspaces.hasAgent = () => true;
  const project = await openProject(root);
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  return project;
};
const stageOf = async (project: Project) => (await readState(project)).stage;
const answersOf = (message: unknown): Answer[] => (Array.isArray(message) ? message : []);

it('goes from the first questions to the next stage without a word of the person', async () => {
  const project = await begun();
  await turn(project, () => ask(project, questions));
  await vi.waitFor(() => expect(said).toHaveLength(1), soon);
  expect(answersOf(said[0]).map((one) => one.isTaken)).toEqual(questions.map(() => true));
  // The list has all of it, with what nobody gives away for them.
  const seen = await workspaces.without(root);
  expect(seen).toMatchObject({ waits: false, unsigned: [] });
  expect(seen?.all.map((one) => ('answer' in one ? one.answer.ruling.answer : ''))).toEqual([
    'internal',
    'all-rights-reserved',
    'private',
    'fr',
    'fr',
    'en',
    'fr',
    'on-request',
  ]);
  const asked = await workspaces.asked(root);
  expect(asked).toMatchObject({ waiting: [], goesAlone: true, without: 8, toSign: [] });
  expect(asked.taken?.map(({ taken }) => taken)[1]).toBe('all-rights-reserved');

  // The files of the start are written once the agent has had its say on them.
  expect(() => execFileSync('git', ['log'], { cwd: root, stdio: 'ignore' })).toThrow();
  await turn(project, async () => {
    for (const box of ['brief', 'identity-sheet']) await prove(project, { stage: 0 }, box);
  });
  await vi.waitFor(async () => expect(await stageOf(project)).toBe(1), soon);
  await vi.waitFor(() => expect(said).toContainEqual({ skill: 'planning' }), soon);
  expect(await workspaces.without(root)).toMatchObject({ unsigned: [0] });
  const words = readFileSync(join(root, '.dummy-proof/person.jsonl'), 'utf8');
  expect(words).not.toContain('the person');

  // They sign it later, on what they read.
  const passed = (await workspaces.without(root))?.all.find((one) => 'passed' in one);
  const print = passed && 'passed' in passed ? passed.passed.print : '';
  expect(await workspaces.signLate(root, [{ stage: 0, print: 'another' }])).toBe('changed');
  expect(await workspaces.signLate(root, [{ stage: 0, print }])).toBe('kept');
  expect(await workspaces.without(root)).toMatchObject({ unsigned: [], all: [] });
}, 60_000);

it('leaves a project alone when no agent was heard in it, and when they want to be waited for', async () => {
  const project = await begun();
  workspaces.hasAgent = () => false;
  // Closed before: a slow machine would find the agent at rest between two of these lines.
  workspaces.leave(root);
  await turn(project, () => ask(project, questions));
  await note(project, 'start');
  // Opened again: what happened before is no news.
  await workspaces.checklist(root);
  await new Promise((later) => setTimeout(later, 2_500 * patience));
  expect(await rulingsOf(project)).toEqual([]);

  workspaces.hasAgent = () => true;
  expect(await workspaces.setPace(root, true)).toBe('kept');
  await turn(project, async () => {});
  await new Promise((later) => setTimeout(later, 1_500 * patience));
  expect(await rulingsOf(project)).toEqual([]);
  expect((await workspaces.asked(root)).waiting).toHaveLength(questions.length);

  // No longer waited for, it goes on at once.
  expect(await workspaces.setPace(root, false)).toBe('kept');
  await vi.waitFor(async () => expect(await rulingsOf(project)).toHaveLength(questions.length), soon);
}, 60_000);

it('goes on by itself where the version before had stopped for a signature', async () => {
  workspaces.goesAlone = false;
  const project = await begun();
  await turn(project, () => ask(project, questions));
  await new Promise((later) => setTimeout(later, 1_000 * patience));
  expect(await rulingsOf(project)).toEqual([]);
  // The one that comes after it.
  workspaces.goesAlone = true;
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'resume' });
  await vi.waitFor(async () => expect(await rulingsOf(project)).toHaveLength(questions.length), soon);
}, 60_000);

it('tells the agent what they want instead, and when they change their mind', async () => {
  const project = await begun();
  await turn(project, () => ask(project, [{ ...questions[0], field: undefined } as unknown as Question]));
  await vi.waitFor(() => expect(said).toHaveLength(1), soon);
  await turn(project, async () => {});
  const [one] = (await workspaces.without(root))?.all ?? [];
  const id = one?.id ?? '';
  expect(await workspaces.wantInstead(root, { id, about: 'The purpose', words: 'A game' })).toBe('kept');
  await vi.waitFor(
    () => expect(said.at(-1)).toMatchObject([{ instead: { about: 'The purpose', words: 'A game' } }]),
    soon,
  );
  await turn(project, async () => {});
  expect(await workspaces.rule(root, [{ id, answer: 'learn' }])).toBe('kept');
  await vi.waitFor(() => expect(said.at(-1)).toMatchObject([{ ruling: { replaces: 'R-1' } }]), soon);
}, 60_000);

it('tries once what it cannot do, and says nothing in the name of the person', async () => {
  const project = await begun();
  const failed = vi.spyOn(console, 'error').mockImplementation(() => {});
  writeFileSync(join(root, '.dummy-proof/project.yaml'), 'purpose: [\n');
  await turn(project, () => ask(project, questions));
  await vi.waitFor(() => expect(failed).toHaveBeenCalled(), soon);
  expect(said).toEqual([]);
  failed.mockRestore();
}, 60_000);

/** The record of delivery is made while its own files say that the project changes. */
it('makes the record of delivery once, and looks at it only when all of it is there', async () => {
  const project = await begun();
  const { stages } = await readPack(core);
  const other = join(work, 'stage-5');
  mkdirSync(other);
  await createProject(other, { documents: 'repository', checklist: stages[5] ?? [] });
  const at = (folder: string, name: string) => join(folder, '.dummy-proof', name);
  const gate = readFileSync(at(other, 'stages/0.yaml'), 'utf8').replace('stage: 0', 'stage: 5');
  const failed = vi.spyOn(console, 'error').mockImplementation(() => {});
  let making = 0;
  const most: number[] = [];
  workspaces.print = async () => {
    most.push(++making);
    // As long as the page takes to print, the project is seen to change.
    for (let count = 0; count < 12; count++) {
      await new Promise((later) => setTimeout(later, 100));
      writeFileSync(at(root, 'stages/note.txt'), `${count}`);
    }
    making--;
    return Buffer.from('%PDF-1.7');
  };
  await turn(project, async () => {
    writeFileSync(at(root, 'stages/5.yaml'), gate);
    const state = readFileSync(at(root, 'state.json'), 'utf8');
    writeFileSync(at(root, 'state.json'), state.replace(/"stage": \d/, '"stage": 5'));
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'ignore' });
    git('init');
    git('add', '.');
    git('-c', 'user.name=a', '-c', 'user.email=a@a.test', 'commit', '-m', 'All of it');
  });
  await vi.waitFor(
    async () => expect(await workspaces.delivery(root)).toMatchObject({ state: 'ready' }),
    soon,
  );
  await new Promise((later) => setTimeout(later, 2_000));
  expect(most).toEqual([1]);
  // The project of the trial before is deleted, and what was still looking at it can say so here.
  const isOfAnother = (error: unknown) =>
    error instanceof EngineError && error.code === 'no-project' && !error.message.includes(root);
  expect(failed.mock.calls.filter(([error]) => !isOfAnother(error))).toEqual([]);
  failed.mockRestore();
}, 60_000);

it('takes only what the interface can send', () => {
  expect(checkLate([{ stage: 0, print: 'a' }])).toEqual([{ stage: 0, print: 'a' }]);
  for (const wrong of [
    'a',
    [{ stage: 9, print: 'a' }],
    [{ stage: 0 }],
    Array(9).fill({ stage: 0, print: 'a' }),
  ])
    expect(() => checkLate(wrong)).toThrow();
  expect(checkWanted({ id: 'a', about: 'b', words: 'c', more: 1 })).toEqual({
    id: 'a',
    about: 'b',
    words: 'c',
  });
  expect(() => checkWanted({ id: 'a' })).toThrow();
});
