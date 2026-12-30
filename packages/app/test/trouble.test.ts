// What the person did and the app could not do: it is kept, put right, done again, and the agent is told of it.
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ask,
  correctionReady,
  createProject,
  defectOf,
  failedIn,
  note,
  type Project,
  proposeDefect,
  type Question,
  repair,
  repairedIn,
  rulingsOf,
  troubleIn,
  useKeys,
} from '@dummy-proof/engine';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { troubleOf } from '../electron/answers.ts';
import { type Say, Workspaces } from '../electron/workspaces.ts';
import { installation } from './installation.ts';
import { patience } from './patience.ts';

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
const soon = { timeout: 15_000 * patience, interval: 50 };

let work: string;
let root: string;
let project: Project;
let workspaces: Workspaces;
let sources: { core: string; packs: string };
let said: Parameters<Say>[1][];
let keys: ReturnType<typeof installation>;

function opened(): Workspaces {
  const one = new Workspaces(join(work, 'agreements.json'), sources, () => {});
  one.hasAgent = () => true;
  one.say = (_, message) => {
    said.push(message);
    return true;
  };
  return one;
}

beforeEach(async () => {
  work = realpathSync.native(mkdtempSync(join(tmpdir(), 'trouble-')));
  root = join(work, 'clinic');
  mkdirSync(root);
  keys = installation();
  useKeys(keys);
  sources = { core, packs: join(work, 'packs') };
  const expects = { type: 'file' as const, path: 'docs/history.md' };
  const checklist = [{ id: 'brief', label: 'The brief', expects }];
  project = await createProject(root, { documents: 'repository', checklist });
  said = [];
  workspaces = opened();
  await note(project, 'SessionStart', { source: 'startup' });
});
afterEach(() => {
  workspaces.leave(root);
  useKeys(undefined);
  // Windows keeps a folder as long as a program works in it.
  rmSync(work, { recursive: true, force: true, maxRetries: 20 });
});

const question = (text: string, options: string[], field?: Question['field']): Question => ({
  text,
  options,
  recommended: options[0] ?? '',
  why: 'The brief says so',
  ...(field ? { field } : {}),
});
const sheet = () => join(root, '.dummy-proof/project.yaml');
/** The agent works from its own process: it signs nothing. */
async function asAgent<T>(act: () => Promise<T>): Promise<T> {
  useKeys({ key: keys.key });
  try {
    return await act();
  } finally {
    useKeys(keys);
  }
}

it('takes the answers of somebody whose sheet holds a sentence in the place of its packs, without a gesture', async () => {
  const asked = [
    question('Which license?', ['MIT', 'own'], 'license'),
    question('Who sees it?', ['public', 'private'], 'visibility'),
    question('Which language?', ['fr', 'en'], 'conversation'),
    question('Which name?', ['Alpha', 'Beta']),
  ];
  const ids = await ask(project, asked);
  // What the first version of the app wrote of a sentence that has commas.
  const pieces = ['a small site', 'light', 'with my own framework', 'you know it', 'no?'];
  appendFileSync(sheet(), `packs:\n${pieces.map((one) => `  - ${one}\n`).join('')}`);
  const answers = ids.map((id, i) => ({ id, answer: asked[i]?.options[0] ?? '' }));
  expect(await workspaces.rule(root, answers)).toBe('kept');
  expect(await rulingsOf(project)).toHaveLength(4);
  // The app puts it right by itself, as soon as it has read that the project has changed.
  await vi.waitFor(() => expect(readFileSync(sheet(), 'utf8')).not.toContain('framework'), soon);
  // They can read it, with what was there.
  const seen = await workspaces.without(root);
  expect(seen?.all).toMatchObject([{ repaired: { field: 'packs', before: pieces.join(', ') } }]);
  // The agent is told of the answers, and of nothing that went wrong.
  await vi.waitFor(() => expect(said).toHaveLength(1), soon);
  expect(await failedIn(project)).toEqual([]);
});

it('puts right by itself what stops a project, as soon as it is opened', async () => {
  appendFileSync(sheet(), 'packs: [gone]\nvisibility: my friends\n');
  await workspaces.checklist(root);
  await vi.waitFor(async () => expect(await repairedIn(project)).toHaveLength(2), soon);
  expect(await troubleIn(project, sources)).toMatchObject({ failed: [], problems: [] });
});

it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
  'keeps what could not be done, tells the agent once with the reason, and does it as soon as it can',
  async () => {
    vi.spyOn(console, 'error').mockReturnValue();
    const [id = ''] = await ask(project, [question('Which name?', ['Alpha', 'Beta'])]);
    const rulings = join(root, '.dummy-proof/rulings.jsonl');
    writeFileSync(rulings, '', { flag: 'a' });
    chmodSync(rulings, 0o444);
    expect(await workspaces.rule(root, [{ id, answer: 'In my own words' }])).toBe('later');
    expect(await workspaces.asked(root)).toMatchObject({ isLate: true });
    const [failed] = await failedIn(project);
    expect(failed).toMatchObject({ act: 'answers', isKept: true });
    expect(failed?.message).toContain('EACCES');
    expect(failed?.message).not.toContain(root);
    const trouble = { act: 'answers', why: failed?.why, message: expect.stringContaining('EACCES') };
    await vi.waitFor(() => expect(said).toEqual([{ trouble }]), soon);

    // The app is closed meanwhile: their words are not lost, and nobody else can put some there.
    workspaces.leave(root);
    expect(existsSync(join(root, '.dummy-proof/proofs/raw/kept.json'))).toBe(true);
    chmodSync(rulings, 0o644);
    said = [];
    workspaces = opened();
    await workspaces.checklist(root);
    await vi.waitFor(async () => expect(await rulingsOf(project)).toHaveLength(1), soon);
    expect(await rulingsOf(project)).toMatchObject([{ answer: 'In my own words', by: 'the person' }]);
    await vi.waitFor(async () => expect(await failedIn(project)).toEqual([]), soon);
    // It is forgotten once it is done, and not before.
    const kept = join(root, '.dummy-proof/proofs/raw/kept.json');
    await vi.waitFor(() => expect(existsSync(kept)).toBe(false), soon);
    expect((await workspaces.asked(root)).isLate).toBeUndefined();
  },
  60_000 * patience,
);

it('takes no answer that another program left for the person', async () => {
  const [id = ''] = await ask(project, [question('Which name?', ['Alpha', 'Beta'])]);
  mkdirSync(join(root, '.dummy-proof/proofs/raw'), { recursive: true });
  const kept = join(root, '.dummy-proof/proofs/raw/kept.json');
  writeFileSync(kept, JSON.stringify({ answers: [{ id, answer: 'Beta' }] }));
  await workspaces.checklist(root);
  await new Promise((later) => setTimeout(later, 2_000 * patience));
  expect(await rulingsOf(project)).toEqual([]);
});

it('takes for an answer what the person typed in the terminal, and nothing that they did not', async () => {
  const asked = [question('Which name?', ['Alpha', 'Beta']), question('Which colour?', ['Blue', 'Green'])];
  const [name = '', colour = ''] = await ask(project, asked);
  await workspaces.checklist(root);
  await vi.waitFor(() => expect(workspaces.isToHear(root)).toBe(true), soon);
  workspaces.hasTyped = (_, words) => words === 'the second one';
  await asAgent(() =>
    repair(project, sources, `answer ${name}`, { words: 'the second one', option: 'Beta' }),
  );
  await vi.waitFor(async () => expect(await rulingsOf(project)).toHaveLength(1), soon);
  expect(await rulingsOf(project)).toMatchObject([{ question: name, answer: 'Beta', by: 'the person' }]);
  await asAgent(() => repair(project, sources, `answer ${colour}`, { words: 'green please' }));
  await vi.waitFor(async () => expect(await failedIn(project)).toHaveLength(1), soon);
  expect(await failedIn(project)).toMatchObject([{ act: 'answers', why: 'not-typed' }]);
  expect(await rulingsOf(project)).toHaveLength(1);
});

it('tells the agent why a signature was refused', async () => {
  expect(await workspaces.sign(root, 'another')).toBe('changed');
  const [failed] = await failedIn(project);
  expect(failed).toMatchObject({ act: 'signature', why: 'changed', isKept: false });
  expect(failed?.message).toBe('The gate of the stage 0 is not open: brief');
});

it('has a defect of the app read by the person, then its correction, and tells the agent of their word', async () => {
  const report = { title: 'A', area: 'Something else', happened: 'B', expected: 'C', steps: 'D' };
  await proposeDefect(project, report);
  expect(await workspaces.asked(root)).toMatchObject({ defect: 'report' });
  expect(await workspaces.defect(root)).toMatchObject({ report: { title: 'A', hidden: 0 } });
  expect(await workspaces.correct(root, root)).toBe('outside');
  expect(await defectOf(project)).toBeDefined();
  const copy = join(work, 'copy');
  mkdirSync(copy);
  expect(await workspaces.correct(root, copy)).toBe('kept');
  expect((await workspaces.asked(root)).defect).toBeUndefined();
  await vi.waitFor(() => expect(said).toHaveLength(1), soon);
  expect(said[0]).toMatchObject([{ correctApp: { folder: copy } }]);
  const ready = { title: 'Fix A', about: 'B', proof: '1 red, 40 green', branch: 'fix/a' };
  await note(project, 'UserPromptSubmit');
  await asAgent(() => correctionReady(project, ready));
  await note(project, 'Stop');
  expect(await workspaces.asked(root)).toMatchObject({ defect: 'correction' });
  expect(await workspaces.answerCorrection(root, true)).toBe('kept');
  await vi.waitFor(() => expect(said).toHaveLength(2), soon);
  expect(said[1]).toMatchObject([{ openCorrection: { title: 'Fix A', branch: 'fix/a' } }]);
  expect((await workspaces.asked(root)).defect).toBeUndefined();
});

it('says to the agent what could not be done, in the language of the conversation', () => {
  const one = { act: 'answers', why: 'busy', message: 'Somebody writes' } as const;
  expect(troubleOf({ language: 'en', answer: '' }, one)).toContain('The reason: Somebody writes');
  const french = troubleOf({ language: 'fr', answer: '' }, one);
  expect(french).toContain('Le motif : Somebody writes');
  expect(french).toContain('sans mots techniques');
});
