import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addWorkaround,
  adoptionOf,
  ask,
  askForThere,
  type BoxTemplate,
  createProject,
  endReview,
  failedIn,
  gateOf,
  leftForAgent,
  note,
  noteStrays,
  noteTold,
  noteWords,
  type Project,
  packsOf,
  planBatches,
  proposeMessage,
  proposeMockup,
  proposeRule,
  prove,
  readPack,
  readState,
  refusalToStop,
  remarksOf,
  repairedIn,
  requestWaiver,
  rulingsOf,
  setBreakdown,
  setScreens,
  startBatch,
  startReview,
  strangersOf,
  untold,
  useKeys,
} from '@dummy-proof/engine';
import {
  answerStrangers,
  fillIdentity,
  NotTaken,
  rule,
  sign,
  type Take,
  type Took,
  waive,
} from '@dummy-proof/engine/person';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { Quick } from '../electron/api.ts';
import { OwnRules } from '../electron/own-rules.ts';
import {
  checkAnswers,
  checkApproval,
  checkAs,
  checkChoices,
  checkMarks,
  checkPart,
  checkPaths,
  checkPlace,
  checkRemark,
  checkRemarks,
  checkRuleAnswer,
  checkStage,
  checkWords,
  type Say,
  Workspaces,
} from '../electron/workspaces.ts';
import { installation } from './installation.ts';
import { patience } from './patience.ts';

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
/** The default is one second: git, and a file that is watched, take more on a computer that does other things. */
const soon = { timeout: 10_000 * patience, interval: 50 };

let work: string;
let root: string;
let project: Project;
let changed: ReturnType<typeof vi.fn<(path: string) => void>>;
let workspaces: Workspaces;

beforeEach(async () => {
  work = realpathSync.native(mkdtempSync(join(tmpdir(), 'workspaces-')));
  root = join(work, 'clinic');
  mkdirSync(root);
  const label = { en: 'The brief', fr: 'Le brief' };
  const expects = { type: 'file' as const, path: 'docs/history.md' };
  project = await createProject(root, {
    documents: 'repository',
    checklist: [{ id: 'brief', label, expects }],
  });
  changed = vi.fn<(path: string) => void>();
  workspaces = new Workspaces(join(work, 'agreements.json'), { core, packs: join(work, 'packs') }, changed);
});
afterEach(() => {
  workspaces.leave(root);
  // Windows keeps a folder as long as a program works in it.
  rmSync(work, { recursive: true, force: true, maxRetries: 20 });
});

/** Puts the project at a stage, with the checklist that comes with the app, without the ones before. */
async function openStage(stage: number): Promise<void> {
  const { stages } = await readPack(core);
  const other = join(work, `stage-${stage}`);
  mkdirSync(other);
  await createProject(other, { documents: 'repository', checklist: stages[stage] ?? [] });
  const at = (folder: string, name: string) => join(folder, '.dummy-proof', name);
  const gate = readFileSync(at(other, 'stages/0.yaml'), 'utf8').replace('stage: 0', `stage: ${stage}`);
  writeFileSync(at(root, `stages/${stage}.yaml`), gate);
  const state = readFileSync(at(root, 'state.json'), 'utf8');
  writeFileSync(at(root, 'state.json'), state.replace(/"stage": \d/, `"stage": ${stage}`));
}

async function proveBrief(): Promise<void> {
  mkdirSync(join(root, 'docs'), { recursive: true });
  writeFileSync(join(root, 'docs/history.md'), 'A clinic');
  await prove(project, { stage: 0 }, 'brief');
}

it('reads the gate at work, and has nothing to say of a folder without a state', async () => {
  expect(await workspaces.checklist(root)).toMatchObject({
    place: { stage: 0 },
    stage: 0,
    isAtWork: true,
    status: 'open',
    open: false,
    missing: ['brief'],
  });
  const bare = join(work, 'bare');
  mkdirSync(bare);
  expect(await workspaces.checklist(bare)).toBeUndefined();
  expect(await workspaces.connections(bare)).toEqual({ hooks: false, server: false });
  await workspaces.starting(bare);
});

it('reads the logs of the list, and no other file by its name', async () => {
  await proveBrief();
  await note(project, 'start');
  await note(project, 'SubagentStart', { agent: 'Explore', id: 'a-1' });
  await noteWords(project, 'a-1', 'Three files');
  const id = 'agent:a-1';
  expect(await workspaces.logs(root, id)).toMatchObject({ all: [{ id }], text: 'Three files' });
  // The words of one that this session did not start are there, and are not of its list.
  await noteWords(project, 'a-2', 'Other words');
  for (const other of ['agent:a-2', 'agent:../../../docs/history', 'docs/history.md', ''])
    expect(await workspaces.logs(root, other)).toEqual({ all: [expect.objectContaining({ id })] });
});

it('reads the files of the project, and shows none that is not in it', async () => {
  const git = (...words: string[]) => execFileSync('git', ['-C', root, ...words]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  writeFileSync(join(root, 'read.md'), 'One\n');
  writeFileSync(join(root, 'logo.png'), png);
  git('init', '-q');
  git('add', '-A');
  git('-c', 'user.name=Ann', '-c', 'user.email=ann@example.com', 'commit', '-qm', 'one');
  expect(await workspaces.filesChanged(root)).toBe(0);
  writeFileSync(join(root, 'read.md'), 'Two\n');
  writeFileSync(join(root, 'logo.png'), Buffer.concat([png, png]));
  writeFileSync(join(root, '.env'), 'KEY=1\n');
  expect(await workspaces.filesChanged(root)).toBe(3);
  const seen = await workspaces.files(root, undefined, 'read.md');
  expect(seen).toMatchObject({
    since: 'commit',
    changed: [{ path: '.env' }, { path: 'logo.png' }, { path: 'read.md', added: 1, removed: 1 }],
    stamp: expect.any(String),
  });

  const read = await workspaces.file(root, 'read.md', 'commit');
  expect(read).toMatchObject({ kind: 'text', before: 'One\n', now: 'Two\n', stamp: seen?.stamp });
  expect(await workspaces.file(root, '.env')).not.toHaveProperty('now');
  expect(await workspaces.file(root, '.env', undefined, true)).toMatchObject({
    kind: 'text',
    now: 'KEY=1\n',
  });

  const logo = async () => (await workspaces.file(root, 'logo.png', 'commit'))?.images;
  const shown = await logo();
  const bytes = (address = '') => workspaces.images.read(address.slice(6, -4));
  expect(await bytes(shown?.before)).toEqual(png);
  expect(await bytes(shown?.now)).toEqual(Buffer.concat([png, png]));
  // Another image has another address: the one of before is not shown in its place.
  writeFileSync(join(root, 'logo.png'), Buffer.concat([png, png, png]));
  expect((await logo())?.now).not.toBe(shown?.now);

  expect(await workspaces.fileAt(root, 'read.md')).toBe(join(root, 'read.md'));
  const bare = join(work, 'bare');
  mkdirSync(bare);
  writeFileSync(join(bare, 'keys.txt'), 'mine');
  for (const outside of ['../bare/keys.txt', join(bare, 'keys.txt')]) {
    await expect(workspaces.fileAt(root, outside), outside).rejects.toThrow('leaves the project');
    await expect(workspaces.file(root, outside), outside).rejects.toThrow('leaves the project');
  }
  expect(await workspaces.fileAt(root, 'nothing.txt')).toBeUndefined();
  expect(await workspaces.file(root, 'nothing.txt')).toEqual({ path: 'nothing.txt', kind: 'none' });
  // A folder that is no project of the app says nothing of its files.
  expect(await workspaces.files(bare)).toBeUndefined();
  expect(await workspaces.file(bare, 'keys.txt')).toBeUndefined();
  expect(await workspaces.filesChanged(bare)).toBe(0);
});

it('signs what the person was shown, and opens the next stage with its own checklist', async () => {
  const closed = await workspaces.checklist(root);
  expect(await workspaces.sign(root, closed?.print ?? '')).toBe('changed');
  expect((await readState(project)).stage).toBe(0);
  await proveBrief();
  // What was on screen before the proof is not what they would sign.
  expect(await workspaces.sign(root, closed?.print ?? '')).toBe('changed');
  const shown = await workspaces.checklist(root);
  expect(shown?.open).toBe(true);
  expect(await workspaces.sign(root, shown?.print ?? '')).toBe('signed');
  expect(await readState(project)).toMatchObject({ stage: 1, status: 'open' });
  const next = await workspaces.checklist(root);
  expect(next).toMatchObject({ stage: 1, isAtWork: true });
  expect(next?.boxes.length).toBeGreaterThan(0);
  // The one behind stays as it was.
  expect(await workspaces.checklist(root, 0)).toMatchObject({
    stage: 0,
    isAtWork: false,
    boxes: [{ id: 'brief', status: 'ticked' }],
  });
});

it('calls the person to sign once the rest is there, and signs what they had on screen', async () => {
  const label = 'The brief is yours';
  const boxes: BoxTemplate[] = [
    { id: 'brief', label, expects: { type: 'file', path: 'docs/history.md' } },
    { id: 'signed', label, expects: { type: 'signature', of: ['docs/history.md'] } },
  ];
  const place = { stage: 0 };
  root = join(work, 'dentist');
  mkdirSync(join(root, 'docs'), { recursive: true });
  writeFileSync(join(root, 'docs/history.md'), 'Not finished');
  project = await createProject(root, { documents: 'repository', checklist: boxes });
  // Still changing: it can be read, and nobody is called.
  expect((await workspaces.asked(root)).toSign).toEqual([]);
  await prove(project, place, 'brief');
  expect((await workspaces.asked(root)).toSign).toEqual([{ place, box: 'signed' }]);
  const shown = await workspaces.toSign(root, place, 'signed');
  expect(shown).toMatchObject({ label, files: [{ text: 'Not finished' }], isToSign: true });
  await proveBrief();
  expect(await workspaces.signBox(root, place, 'signed', shown?.print ?? '')).toBe('changed');
  expect(readFileSync(join(root, '.dummy-proof/person.jsonl'), 'utf8')).toBe('');
  const now = await workspaces.toSign(root, place, 'signed');
  expect(await workspaces.signBox(root, place, 'signed', now?.print ?? '')).toBe('kept');
  expect((await workspaces.asked(root)).toSign).toEqual([]);
  expect(await workspaces.toSign(root, place, 'signed')).toMatchObject({
    files: [{ text: 'A clinic' }],
    signed: expect.stringMatching(/^2/),
    isToSign: false,
  });
  // Changed since, it is not signed any more.
  writeFileSync(join(root, 'docs/history.md'), 'Another one');
  expect(await workspaces.toSign(root, place, 'signed')).toMatchObject({ isToSign: true });
  await expect(workspaces.toSign(root, place, 'none')).rejects.toMatchObject({ code: 'unknown' });
  expect(await workspaces.toSign(work, place, 'signed')).toBeUndefined();
});

it('sends the agent on once the person signed a stage, when it reads a message', async () => {
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  const signIt = async () => workspaces.sign(root, (await workspaces.checklist(root))?.print ?? '');
  await proveBrief();
  await note(project, 'SessionStart', { source: 'startup' });
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop');
  expect(await signIt()).toBe('signed');
  expect(say).toHaveBeenCalledOnce();
  expect(say.mock.calls[0]?.[1]).toEqual({ skill: 'planning' });
});

it('leads the agent to the next stage at the end of its turn, when the person signed in the middle of it', async () => {
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  await note(project, 'UserPromptSubmit');
  await proveBrief();
  expect(await workspaces.sign(root, (await workspaces.checklist(root))?.print ?? '')).toBe('signed');
  // It ends the turn of the stage before, and is not sent back to boxes that it was told nothing of.
  expect(await refusalToStop(project)).toBeUndefined();
  expect(say).not.toHaveBeenCalled();
  await note(project, 'Stop');
  await vi.waitFor(() => expect(say).toHaveBeenCalled(), soon);
  await note(project, 'UserPromptSubmit');
  expect(await refusalToStop(project)).toContain('The gate is closed');
  await note(project, 'Stop');
  await new Promise((done) => setTimeout(done, 300));
  expect(say.mock.calls.map(([, message]) => message)).toEqual([{ skill: 'planning' }]);
});

it('has the agent go on once the person signed what it waited for, and does not wake it for nothing', async () => {
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  await openStage(7);
  await note(project, 'SessionStart', { source: 'startup' });
  await note(project, 'UserPromptSubmit');
  mkdirSync(join(root, 'docs'), { recursive: true });
  const write = (text: string) => writeFileSync(join(root, 'docs/showcase.md'), text);
  const place = { stage: 7 };
  const signIt = async () => {
    const { print = '' } = (await workspaces.toSign(root, place, 'showcase-read')) ?? {};
    expect(await workspaces.signBox(root, place, 'showcase-read', print)).toBe('kept');
  };
  write('# Clinic\n');
  await workspaces.starting(root);
  // In the middle of its turn, it waits for the end of it.
  await signIt();
  expect(say).not.toHaveBeenCalled();
  await note(project, 'Stop');
  await vi.waitFor(() => expect(say).toHaveBeenCalled(), soon);
  const left = ['showcase', 'showcase-images', 'changelog', 'readme', 'tag'];
  expect(say).toHaveBeenCalledExactlyOnceWith(root, { goOn: left }, undefined);
  // Signed again, nothing more is for the agent to do than before.
  await note(project, 'Stop');
  const first = await workspaces.toSign(root, place, 'showcase-read');
  expect(first?.isToSign).toBe(false);
  await new Promise((done) => setTimeout(done, 300));
  expect(say).toHaveBeenCalledOnce();
});

it('types nothing by itself while the person writes to the agent, and does it after', async () => {
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  let isWriting = true;
  workspaces.isWriting = () => isWriting;
  await openStage(7);
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop');
  mkdirSync(join(root, 'docs'), { recursive: true });
  writeFileSync(join(root, 'docs/showcase.md'), '# Clinic\n');
  const place = { stage: 7 };
  const { print = '' } = (await workspaces.toSign(root, place, 'showcase-read')) ?? {};
  expect(await workspaces.signBox(root, place, 'showcase-read', print)).toBe('kept');
  await new Promise((done) => setTimeout(done, 300));
  expect(say).not.toHaveBeenCalled();
  // Nothing else happens in the project: the end of what they write is enough.
  isWriting = false;
  await vi.waitFor(() => expect(say).toHaveBeenCalledOnce(), soon);
  expect(say.mock.calls[0]?.[1]).toHaveProperty('goOn');
});

it('has the agent go on once the person agreed to the command it asked for, and only then', async () => {
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  const label = { en: 'The lint', fr: 'Le lint' };
  const lint = (name: string): BoxTemplate => ({
    id: name,
    label,
    expects: { type: 'command', command: [process.execPath, '-e', `console.log('${name}')`], prints: name },
  });
  root = join(work, 'dentist');
  mkdirSync(root);
  project = await createProject(root, { documents: 'repository', checklist: [lint('one')] });
  project = { ...project, agreements: join(work, 'agreements.json') };
  await note(project, 'SessionStart', { source: 'startup' });
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop');
  const agreeIt = async () => workspaces.agree(root, (await workspaces.waiting(root))?.print ?? '');
  // They read what a project brings before anything is asked: the agent does not start for that.
  const before = readFileSync(join(root, '.dummy-proof/stages/0.yaml'), 'utf8');
  expect(await agreeIt()).toBe(true);
  expect(say).not.toHaveBeenCalled();
  writeFileSync(join(root, '.dummy-proof/stages/0.yaml'), before.replaceAll("'one'", "'two'"));
  expect((await prove(project, { stage: 0 }, 'one')).reason).toBe('not-agreed');
  expect((await workspaces.asked(root)).isToAgree).toBe(true);
  expect(await agreeIt()).toBe(true);
  expect(say).toHaveBeenCalledExactlyOnceWith(root, { goOn: ['one'] }, undefined);
  expect((await workspaces.asked(root)).isToAgree).toBeUndefined();
});

it('takes no signature when the next stage cannot be opened', async () => {
  await proveBrief();
  const sheet = join(root, '.dummy-proof/project.yaml');
  // It is there, and one of its boxes goes before one that is nowhere: nobody can put that right for them.
  const its = join(work, 'packs/lamp');
  mkdirSync(join(its, 'gates'), { recursive: true });
  const about = 'format: 1\nname: lamp\nversion: "1"\nlanguages: [en]\ndescription: { en: Lamps }\n';
  writeFileSync(join(its, 'pack.yaml'), about);
  const lost = { id: 'late', label: { en: 'Late' }, expects: { type: 'signature' }, before: 'nowhere' };
  writeFileSync(join(its, 'gates/late.yaml'), JSON.stringify({ stages: { 6: [lost] } }));
  writeFileSync(sheet, 'documents: repository\npacks: [lamp]\ngates: [late]\n');
  const print = (await workspaces.checklist(root))?.print ?? '';
  vi.spyOn(console, 'error').mockReturnValue();
  expect(await workspaces.sign(root, print)).toBe('no-pack');
  expect(readFileSync(join(root, '.dummy-proof/person.jsonl'), 'utf8')).toBe('');
  expect(await readState(project)).toMatchObject({ stage: 0, status: 'gate-ready' });
  // The agent knows why.
  expect(await failedIn(project)).toMatchObject([{ act: 'signature', why: 'damaged', isKept: false }]);
});

it('signs all the same when the sheet names a pack that is not there', async () => {
  await proveBrief();
  writeFileSync(join(root, '.dummy-proof/project.yaml'), 'documents: repository\npacks: [missing]\n');
  const print = (await workspaces.checklist(root))?.print ?? '';
  expect(await workspaces.sign(root, print)).toBe('signed');
  expect(await readState(project)).toMatchObject({ stage: 1 });
  expect(await repairedIn(project)).toMatchObject([{ field: 'packs', before: 'missing' }]);
});

it('goes on from a signature that was given and not followed', async () => {
  await proveBrief();
  const print = (await workspaces.checklist(root))?.print ?? '';
  // Said wherever they are: nothing else waits, and nobody would tell them.
  expect(await workspaces.asked(root)).toMatchObject({
    ...{ waiting: [], toSign: [] },
    stageToSign: { stage: 0, print },
  });
  // The app was closed just after.
  await sign(project, print);
  const shown = await workspaces.checklist(root);
  expect(shown).toMatchObject({ stage: 0, status: 'signed', open: true });
  expect(await workspaces.sign(root, shown?.print ?? '')).toBe('signed');
  expect((await readState(project)).stage).toBe(1);
  expect((await workspaces.asked(root)).stageToSign).toBeUndefined();
});

it('works in series with an agent that plays each role itself, whatever the sheet says', async () => {
  expect(await workspaces.work(root)).toBe('sub-agents');
  workspaces.isAlone = (path) => path === root;
  expect(await workspaces.work(root)).toBe('in-series');
});

it('shows the batch at work in its stage, and where it is among the others', async () => {
  const file = (name: string) => join(root, '.dummy-proof', name);
  const state = await readState(project);
  writeFileSync(
    file('stages/4.yaml'),
    'since: 2026-01-09T00:00:00.000Z\nboxes:\n  - id: batches\n    label: Done\n    expects: { type: signature }\n    status: empty\n',
  );
  writeFileSync(file('state.json'), JSON.stringify({ ...state, stage: 4 }));
  await planBatches(project, [
    { id: '0001-dates', adr: 'docs/adr/0001.md', tests: ['test/dates.test.ts'] },
    { id: '0002-notes', adr: 'docs/adr/0002.md', tests: ['test/notes.test.ts'] },
  ]);
  // Its own box is waived, and yet nothing is signed: there are batches to do.
  await waive(project, { stage: 4 }, 'batches', 'Seen');
  const early = await workspaces.checklist(root);
  expect(early).toMatchObject({ place: { stage: 4 }, open: true, batchesLeft: 2 });
  expect(await workspaces.sign(root, early?.print ?? '')).toBe('changed');
  expect((await readState(project)).stage).toBe(4);
  writeFileSync(file('project.yaml'), `${readFileSync(file('project.yaml'), 'utf8')}work: in-series\n`);
  await startBatch(project, '0001-dates', [
    { id: 'suite', label: 'Green', expects: { type: 'file', path: 'suite.md' } },
  ]);
  expect(await workspaces.checklist(root)).toMatchObject({
    place: { batch: '0001-dates' },
    stage: 4,
    isAtWork: true,
    batch: { id: '0001-dates', position: 1, count: 2, work: 'in-series' },
    missing: ['suite'],
    batchesLeft: 0,
  });
});

it('takes back the word of the person for a deployment, once it has started', soon, async () => {
  const label = { en: 'a', fr: 'b' };
  const boxes = [{ id: 'online', label, expects: { type: 'step', is: 'deployment' }, status: 'empty' }];
  const since = new Date().toISOString();
  writeFileSync(join(root, '.dummy-proof/stages/0.yaml'), JSON.stringify({ stage: 0, since, boxes }));
  execFileSync('git', ['init', '-q'], { cwd: root });
  await fillIdentity(project, { deployCommand: [process.execPath, '-e', ''] });
  const known = { ...project, agreements: join(work, 'agreements.json') };
  const kept = () => readFileSync(known.agreements, 'utf8');
  await workspaces.checklist(root);
  expect((await prove(known, { stage: 0 }, 'online')).reason).toBe('not-agreed');
  expect(await workspaces.agree(root, (await workspaces.waiting(root))?.print ?? '')).toBe(true);
  // Something else moves: it still waits for the agent.
  changed.mockClear();
  await note(project, 'UserPromptSubmit');
  await vi.waitFor(() => expect(changed).toHaveBeenCalled(), soon);
  await new Promise((done) => setTimeout(done, 300));
  expect(kept()).toContain('"launch"');
  await prove(known, { stage: 0 }, 'online');
  await vi.waitFor(() => expect(kept()).not.toContain('"launch"'), soon);
});

it('says that a project has changed, whoever changed it, and not when it is only read', async () => {
  await workspaces.checklist(root);
  // An instant after it starts to follow a project, the app says so once by itself.
  await vi.waitFor(() => expect(changed).toHaveBeenCalled(), soon);
  await new Promise((done) => setTimeout(done, 300 * patience));
  changed.mockClear();
  for (let i = 0; i < 3; i++) await workspaces.checklist(root);
  await new Promise((done) => setTimeout(done, 300));
  expect(changed).not.toHaveBeenCalled();
  const start = performance.now();
  await proveBrief();
  const took = performance.now() - start;
  await vi.waitFor(() => expect(changed).toHaveBeenCalledWith(root), soon);
  // Six files for one box, and a few words for them. A slow computer writes them further apart.
  await new Promise((done) => setTimeout(done, 300));
  expect(changed.mock.calls.length).toBeLessThanOrEqual(Math.min(5, Math.max(3, took / 150)));
});

it('knows which parts of the plugin have answered since it started the agent', async () => {
  await workspaces.starting(root);
  expect(await workspaces.connections(root)).toEqual({ hooks: false, server: false });
  expect(await workspaces.heardOf(root)).toEqual({ hooks: false, server: false });
  const since = new Date(Date.now() + 60_000).toISOString();
  await note(project, 'SessionStart', { source: 'startup' });
  expect(await workspaces.heardOf(root)).toEqual({ hooks: true, server: false });
  expect(await workspaces.heardOf(root, since)).toEqual({ hooks: false, server: false });
  // Its hooks cannot say that they are there: nobody knows, and nothing is said of them.
  writeFileSync(join(root, '.dummy-proof/state.json'), '{ "schema": 7 }');
  expect(await workspaces.heardOf(root)).toBeUndefined();
  expect(await workspaces.heardOf(join(root, 'docs'))).toBeUndefined();
});

const question = { text: 'Which name?', options: ['Alpha', 'Beta'], recommended: 'Beta', why: 'Shorter' };

it('records the answers of the person, and tells the agent once, when it reads a message', async () => {
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  await note(project, 'UserPromptSubmit');
  const [id = ''] = await ask(project, [question, { ...question, text: 'Which colour?' }]);
  expect(await workspaces.asked(root)).toMatchObject({ waiting: [{ id, question }, {}], isHeld: false });

  expect(await workspaces.rule(root, [{ id, answer: 'Neither, "Gamma"' }])).toBe('kept');
  // In the middle of its turn, it could be asking for a permission.
  expect(say).not.toHaveBeenCalled();
  expect(await workspaces.asked(root)).toMatchObject({ waiting: [{}], isHeld: true });

  // Its turn ends in its own process.
  await note(project, 'Stop');
  await vi.waitFor(() => expect(say).toHaveBeenCalled(), soon);
  await vi.waitFor(async () => expect((await workspaces.asked(root)).isHeld).toBe(false), soon);
  await note(project, 'Stop');
  await new Promise((done) => setTimeout(done, 300));
  expect(say).toHaveBeenCalledExactlyOnceWith(
    root,
    [{ id, ruling: expect.objectContaining({ id: 'R-1', answer: 'Neither, "Gamma"' }) }],
    undefined,
  );
  // They change their mind: nothing is written over the first one, and the agent is told of the other.
  expect(await workspaces.rule(root, [{ id, answer: 'Alpha' }])).toBe('kept');
  expect(await rulingsOf(project)).toMatchObject([{ id: 'R-2', answer: 'Alpha', replaces: 'R-1' }]);
  const kept = readFileSync(join(root, '.dummy-proof/rulings.jsonl'), 'utf8');
  expect(kept).toContain('Neither, \\"Gamma\\"');
  await vi.waitFor(() => expect(say).toHaveBeenCalledTimes(2), soon);
  expect(await workspaces.rule(root, [{ id: 'q-unknown', answer: 'Alpha' }])).toBe('changed');
});

it('reads a message again when the agent never took the last one', async () => {
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    expect(await workspaces.press(root, 'ok')).toBe(true);
    vi.advanceTimersByTime(59_000);
    expect(await workspaces.press(root, 'ok')).toBe(false);
    vi.advanceTimersByTime(1_000);
    expect(await workspaces.buttons(root)).toMatchObject({ doing: 'reading' });
    expect(await workspaces.press(root, 'ok')).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it('says which language the conversation of the project is in', async () => {
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  appendFileSync(join(root, '.dummy-proof/project.yaml'), 'conversation: de\n');
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  const [id = ''] = await ask(project, [question]);
  await workspaces.rule(root, [{ id, answer: 'Größer, bitte' }]);
  expect(say).toHaveBeenCalledExactlyOnceWith(
    root,
    [{ id, ruling: expect.objectContaining({ answer: 'Größer, bitte' }) }],
    { language: 'de', name: 'German' },
  );
});

it('types the message of a button only when the agent reads one', async () => {
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
  git('init', '-q');
  git('remote', 'add', 'origin', 'https://example.com/clinic.git');
  await workspaces.starting(root);
  const after = async (event: string) => {
    await note(project, event);
    return [(await workspaces.buttons(root)).doing, await workspaces.press(root, 'ok')];
  };
  expect(await workspaces.buttons(root)).toEqual({ doing: 'unknown' });
  expect(await workspaces.press(root, 'ok')).toBe(false);
  expect(await after('UserPromptSubmit')).toEqual(['working', false]);
  // It would answer in the place of the person.
  expect(await after('PermissionRequest')).toEqual(['asking', false]);
  expect(await after('SessionEnd')).toEqual(['unknown', false]);
  expect(say).not.toHaveBeenCalled();
  expect(await after('Stop')).toEqual(['reading', true]);
  // Nothing more, until the plugin says that the agent took it: neither a button nor an answer.
  expect(await workspaces.buttons(root)).toMatchObject({ doing: 'working' });
  expect(await workspaces.press(root, 'push')).toBe(false);
  const [id = ''] = await ask(project, [question]);
  expect(await workspaces.rule(root, [{ id, answer: 'Alpha' }])).toBe('kept');
  expect(say).toHaveBeenCalledOnce();
  await note(project, 'UserPromptSubmit');
  await noteTold(project, await untold(project));
  await note(project, 'Stop');
  expect(await Promise.all(['push', 'commit'].map((one) => workspaces.press(root, one as Quick)))).toEqual([
    true,
    false,
  ]);
  expect(say.mock.calls.map(([, message]) => message)).toEqual(['ok', 'push']);

  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop');
  git('remote', 'remove', 'origin');
  expect(await workspaces.buttons(root)).toEqual({ doing: 'reading', noPush: 'no-remote' });
  expect(await workspaces.press(root, 'push')).toBe(false);
  git('remote', 'add', 'origin', 'https://example.com/clinic.git');
  // However it is written: only a go-ahead is one.
  appendFileSync(join(root, '.dummy-proof/project.yaml'), 'push: Never\n');
  expect(await workspaces.buttons(root)).toEqual({ doing: 'reading', noPush: 'never' });
  expect(await workspaces.press(root, 'push')).toBe(false);
  expect(await workspaces.press(root, 'commit')).toBe(true);
});

it('starts a project with its brief, once', async () => {
  const folder = join(work, 'new');
  mkdirSync(folder);
  const history = () => readFileSync(join(folder, 'docs/history.md'), 'utf8');
  expect(await workspaces.begin(folder, [{ from: 'Typed', text: 'A booking tool' }])).toBe('kept');
  const kept = history();
  expect(kept).toContain('A booking tool');
  const shown = await workspaces.checklist(folder);
  expect(shown?.boxes.map(({ id }) => id)).toEqual(['brief', 'identity-sheet', 'license', 'starter-kit']);
  expect(await workspaces.begin(folder, [{ from: 'Typed', text: 'Another' }])).toBe('there');
  expect(history()).toBe(kept);
  writeFileSync(join(folder, '.dummy-proof/project.yaml'), '');
  expect(await workspaces.begin(folder, [{ from: 'Typed', text: 'Another' }])).toBe('there');
  workspaces.leave(folder);
});

it('fills the identity sheet with what the person says, and says why when it does not', async () => {
  expect(await workspaces.identity(join(work, 'nowhere'))).toBeUndefined();
  expect(await workspaces.identity(root)).toMatchObject({ repository: 'none', values: {} });
  // The agent begins by itself, as long as something is missing and nothing is asked.
  expect(await workspaces.firstLead(root)).toEqual({ skill: 'kickoff' });
  expect(await workspaces.fill(root, 'interfaceLanguages', 'en, fr')).toBe('kept');
  // A sentence is no value of it: the agent reads it, and the field is still to fill.
  expect(await workspaces.fill(root, 'visibility', 'for my friends')).toBe('words');
  expect((await workspaces.identity(root))?.missing).toContain('visibility');
  expect(await workspaces.fill(root, 'constructor', 'x')).toBe('damaged');
  expect(await workspaces.fill(root, 'url', `sk-ant-${'a1B2'.repeat(12)}`)).toBe('secret');
  const address = 'https://example.com/clinic.git';
  expect(await workspaces.fill(root, 'remote', address)).toBe('kept');
  expect(await workspaces.repository(root, 'https://example.com/other.git')).toBe('changed');
  expect(await workspaces.repository(root, address)).toBe('kept');
  expect(await workspaces.repository(root)).toBe('exists');
  expect(await workspaces.usual(root)).toBe('kept');
  expect(await workspaces.identity(root)).toMatchObject({
    repository: 'own',
    missing: ['purpose', 'license'],
    usual: {},
    values: { interfaceLanguages: ['en', 'fr'], visibility: 'private' },
  });
  expect(await workspaces.fill(root, 'purpose', 'learn')).toBe('kept');
  const asked = { ...question, options: ['MIT', 'own'], recommended: 'MIT', field: 'license' as const };
  const [id = ''] = await ask(project, [asked]);
  expect(await workspaces.firstLead(root)).toBeUndefined();
  expect(await workspaces.rule(root, [{ id, answer: 'own' }])).toBe('kept');
  expect(await workspaces.firstLead(root)).toBeUndefined();
  expect(await workspaces.identity(root)).toMatchObject({ missing: [], values: { license: 'own' } });
});

it('takes an answer in their own words, and the ones after a sheet that names packs that nobody can find', async () => {
  const packs = { ...question, options: ['core, web', 'core'], recommended: 'core', field: 'packs' as const };
  const sheet = join(root, '.dummy-proof/project.yaml');
  const [first = ''] = await ask(project, [packs]);
  const words = 'I want a light site, made with my own framework, no?';
  expect(await workspaces.rule(root, [{ id: first, answer: words }])).toBe('kept');
  expect(await rulingsOf(project)).toMatchObject([{ answer: words, wordsFor: 'packs' }]);
  expect(readFileSync(sheet, 'utf8')).not.toContain('light site');
  // What a version before this one wrote there.
  appendFileSync(sheet, 'packs:\n  - I want a light site\n  - made with my own framework\n');
  const [again = '', other = ''] = await ask(project, [packs, question]);
  const answers = [
    { id: other, answer: 'Alpha' },
    { id: again, answer: 'core' },
  ];
  expect(await workspaces.rule(root, answers)).toBe('kept');
  expect(await workspaces.identity(root)).toMatchObject({ values: { packs: ['core'] } });
  // One that has a name, and that is not on this computer.
  const [lost = ''] = await ask(project, [packs]);
  expect(await workspaces.rule(root, [{ id: lost, answer: 'core, gone' }])).toBe('kept');
  expect(await workspaces.identity(root)).toMatchObject({ values: { packs: ['core'] } });
  expect(await workspaces.fill(root, 'packs', 'core, gone')).toBe('words');
  expect(await untold(project)).toMatchObject([
    {},
    {},
    {},
    {},
    { said: { field: 'packs', words: 'core, gone' } },
  ]);
});

it('says which packs the project can take, and what the ones that it took say is usual for its stack', async () => {
  const its = join(work, 'packs/lamp');
  mkdirSync(its, { recursive: true });
  const about = 'format: 1\nname: lamp\nversion: "1"\nlanguages: [en]\ndescription: { en: Lamps }\n';
  writeFileSync(join(its, 'pack.yaml'), `${about}usual: { code: [lib], testReport: out/t.xml }\n`);
  const lamp = { name: 'lamp', description: { en: 'Lamps' } };
  const seen = await workspaces.identity(root);
  expect(seen?.packs).toContainEqual(lamp);
  expect(seen?.offered).toEqual({});
  expect(await workspaces.fill(root, 'packs', 'core, lamp')).toBe('kept');
  expect((await workspaces.identity(root))?.offered).toEqual({ code: ['lib'], testReport: 'out/t.xml' });
  expect(await workspaces.usual(root)).toBe('kept');
  expect(await workspaces.identity(root)).toMatchObject({ offered: {}, values: { code: ['lib'] } });
  // It is not there any more: the sheet is, for the person to correct it.
  rmSync(its, { recursive: true });
  expect(await workspaces.identity(root)).toMatchObject({ offered: {}, values: { packs: ['core', 'lamp'] } });
  expect(await workspaces.usual(root)).toBe('kept');
});

it('shows the starter kit, writes what is approved and commits it with the message of the person', async () => {
  const folder = join(work, 'kit');
  mkdirSync(folder);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: folder, encoding: 'utf8' });
  await workspaces.begin(folder, [{ from: 'Typed', text: 'A booking tool' }]);
  expect(await workspaces.kit(folder, '')).toBeUndefined();
  expect(await workspaces.kit(join(work, 'nowhere'), '')).toBeUndefined();
  expect(await workspaces.repository(folder)).toBe('kept');
  git('config', 'user.name', 'Somebody');
  git('config', 'user.email', 'somebody@example.com');
  git('config', 'commit.gpgsign', 'false');
  expect(await workspaces.usual(folder)).toBe('kept');
  expect((await workspaces.identity(folder))?.kit).toBeUndefined();
  expect(await workspaces.fill(folder, 'license', 'own')).toBe('kept');
  expect(await workspaces.fill(folder, 'purpose', 'internal')).toBe('kept');
  expect((await workspaces.identity(folder))?.kit).toBe('waits');
  expect((await workspaces.kit(folder, ''))?.needs).toBe('text');
  expect(await workspaces.bringLicense(folder, undefined)).toBe('damaged');
  expect(await workspaces.bringLicense(folder, 'Be kind.\n')).toBe('kept');
  const { print = '', files = [] } = (await workspaces.kit(folder, '')) ?? {};
  const names = files.map(({ path }) => path);
  expect(await workspaces.commitKit(folder, 'Start')).toBe('changed');
  expect(await workspaces.approveKit(folder, { print: 'other', files: names })).toBe('changed');
  expect(existsSync(join(folder, 'README.md'))).toBe(false);
  expect(await workspaces.approveKit(folder, { print, files: ['README.md'] })).toBe('kept');
  expect(await workspaces.commitKit(folder, 'Start')).toBe('closed');
  const { print: now = '' } = (await workspaces.kit(folder, '')) ?? {};
  expect(await workspaces.approveKit(folder, { print: now, files: names })).toBe('kept');
  expect((await workspaces.identity(folder))?.kit).toBe('approved');
  writeFileSync(join(folder, '.git/index.lock'), '');
  expect(await workspaces.commitKit(folder, 'Start')).toBe('git');
  rmSync(join(folder, '.git/index.lock'));
  expect(await workspaces.commitKit(folder, ' first blood ')).toBe('kept');
  expect(git('log', '--format=%B')).toBe(' first blood \n\n');
  expect((await workspaces.identity(folder))?.kit).toBe('committed');
  workspaces.leave(folder);
});

it('opens to the agent what the person chose, and closes it', async () => {
  const model = join(work, 'model');
  mkdirSync(model);
  writeFileSync(join(model, '.env'), '');
  const nowhere = join(work, 'nowhere');
  expect(await workspaces.readings(nowhere)).toEqual([]);
  expect(await workspaces.openReading(nowhere, model, 'model')).toBe('changed');
  expect(await workspaces.openReading(root, model, 'model')).toBe('kept');
  expect(await workspaces.readings(root)).toEqual([{ path: '../model', as: 'model', state: 'open' }]);
  expect(await workspaces.openReading(root, join(model, '.env'), 'rules')).toBe('secret');
  expect(await workspaces.openReading(root, root, 'rules')).toBe('exists');
  expect(await workspaces.openReading(root, homedir(), 'rules')).toBe('outside');
  await expect(workspaces.openReading(root, nowhere, 'rules')).rejects.toThrow('Nothing to read');
  expect(await workspaces.closeReading(root, '../model')).toBe('kept');
  expect(await workspaces.readings(root)).toEqual([]);
  expect(checkAs('rules')).toBe('rules');
  expect(() => checkAs('all')).toThrow();
});

it('tells the agent what the person is about to choose, for it not to ask', async () => {
  const folder = join(work, 'after');
  mkdirSync(folder);
  await workspaces.begin(folder, [], 'model');
  expect(await workspaces.firstLead(folder)).toEqual({ skill: 'kickoff', about: 'model' });
  expect(await workspaces.firstLead(root)).toEqual({ skill: 'kickoff' });
  workspaces.leave(folder);
});

it('asks the agent for a change in the starter kit, only when it reads a message', async () => {
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  expect(await workspaces.askAboutKit(root, 'Shorter')).toBe(false);
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop');
  expect(await workspaces.askAboutKit(root, 'Shorter')).toBe(true);
  expect(say).toHaveBeenCalledExactlyOnceWith(root, { kit: 'Shorter' }, undefined);
  // It has just been typed: a second one would wait in the agent.
  expect(await workspaces.askAboutKit(root, 'Again')).toBe(false);
});

it('has the agent look at a workaround, marked until somebody has, and says where a register cannot be read', async () => {
  expect(await workspaces.workarounds(root)).toEqual([]);
  writeFileSync(join(root, 'Dockerfile'), 'FROM base\n');
  const words = { what: 'Pinned', files: ['Dockerfile'], why: 'None', remove: 'Take it', check: 'It is out' };
  await addWorkaround(project, words);
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  // The agent reads no message: it is marked, and is told by what it reads when it starts.
  expect(await workspaces.checkWorkaround(root, 'W-1', true)).toBe('kept');
  expect(say).not.toHaveBeenCalled();
  expect(await workspaces.workarounds(root)).toMatchObject([{ id: 'W-1', status: 'to-check' }]);
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop');
  await workspaces.checkWorkaround(root, 'W-1', true);
  expect(say).toHaveBeenCalledExactlyOnceWith(
    root,
    { workaround: expect.objectContaining({ id: 'W-1', check: 'It is out' }) },
    undefined,
  );
  // The person looked by themselves: the agent has nothing to do.
  expect(await workspaces.checkWorkaround(root, 'W-1', false)).toBe('kept');
  expect(await workspaces.workarounds(root)).toMatchObject([{ status: 'in-place' }]);
  expect(say).toHaveBeenCalledOnce();
  await expect(workspaces.checkWorkaround(root, 'W-2', true)).rejects.toMatchObject({ code: 'unknown' });
  writeFileSync(join(root, 'docs/workarounds.md'), 'Mine\n');
  expect(await workspaces.workarounds(root)).toEqual({ line: 1 });
});

describe('what the person pins on their product', () => {
  const page = (name: string) => ({
    name,
    address: 'http://localhost:3000/',
    shots: [{ device: 'desktop' as const, width: 1280, height: 800, image: Buffer.from(name) }],
  });
  const pin = { picture: 0, device: 'desktop' as const, x: 0.5, y: 0.5, text: 'It slips' };
  const nameIn = (address = '') => address.replace(/^drawn\/|\.png$/g, '');

  it('is on ten pages at most, and is told to the agent once it is sent', soon, async () => {
    await openStage(4);
    const say = vi.fn<Say>(() => true);
    workspaces.say = say;
    workspaces.hasAgent = () => true;
    await note(project, 'SessionStart', { source: 'startup' });
    for (let i = 1; i <= 11; i++) workspaces.keepPage(root, page(`Page ${i}`));
    expect(workspaces.keepPage(root, page('Page 12')).map(({ name }) => name)).toEqual(
      Array.from({ length: 10 }, (_, i) => `Page ${i + 1}`),
    );
    expect(await workspaces.sendCorrections(root, [pin])).toBe('kept');
    expect(say.mock.calls.map(([, message]) => message)).toMatchObject([[{ corrections: { points: 1 } }]]);
    // The report has them: a second one begins with nothing.
    expect(await workspaces.sendCorrections(root, [pin])).toBe('damaged');
    expect(workspaces.keepPage(root, page('Another')).map(({ name }) => name)).toEqual(['Another']);
  });

  it(
    'is read again once it is sent, and taken out until it is corrected: the agent is told',
    soon,
    async () => {
      await openStage(4);
      const say = vi.fn<Say>(() => true);
      workspaces.say = say;
      workspaces.hasAgent = () => true;
      await note(project, 'SessionStart', { source: 'startup' });
      expect(await workspaces.reports(root)).toEqual([]);
      workspaces.keepPage(root, page('Booking'));
      await workspaces.sendCorrections(root, [pin, { ...pin, text: 'It is late' }]);
      const [report, ...others] = await workspaces.reports(root);
      if (!report) throw new Error('No report');
      expect(others).toEqual([]);
      expect(report).toMatchObject({
        state: 'unplanned',
        points: [
          { id: 'P-1', screen: 'Booking', text: 'It slips', at: { x: 640, y: 400 } },
          { id: 'P-2', text: 'It is late' },
        ],
      });
      const [first] = report.points;
      expect((await workspaces.images.read(nameIn(first?.image)))?.toString()).toBe('Booking');
      const stateIs = async (status: string) => {
        const file = join(root, '.dummy-proof/state.json');
        const state = JSON.parse(readFileSync(file, 'utf8'));
        writeFileSync(file, JSON.stringify({ ...state, batches: [{ id: report.batch, status }] }));
        return (await workspaces.reports(root))[0]?.state;
      };
      expect(await stateIs('todo')).toBe('planned');
      expect(await stateIs('in-progress')).toBe('at-work');
      expect(await stateIs('done')).toBe('done');
      expect(await workspaces.takeOut(root, report.batch, ['P-1'])).toBe('changed');
      await stateIs('todo');
      await note(project, 'UserPromptSubmit');
      await note(project, 'Stop');
      say.mockClear();
      expect(await workspaces.takeOut(root, report.batch, ['P-1'])).toBe('kept');
      expect((await workspaces.reports(root))[0]?.points.map(({ outAt }) => outAt !== undefined)).toEqual([
        true,
        false,
      ]);
      expect(say.mock.calls.map(([, message]) => message)).toMatchObject([
        [{ takenOut: { points: ['P-1'], isNone: false } }],
      ]);
      expect(await workspaces.takeOut(root, report.batch, ['P-2'])).toBe('kept');
      expect((await workspaces.reports(root))[0]?.state).toBe('over');
    },
  );
});

describe('what the workarounds wait for', () => {
  let says = '';
  /** A pack of the person that can look a file up, and a workaround that waits for what it says. */
  const waits = async () => {
    says = `process.stdout.write(require("node:fs").readFileSync(${JSON.stringify(`${root}/`)}+process.argv[1]+".txt","utf8"))`;
    const packs = join(work, 'core');
    cpSync(core, packs, { recursive: true });
    const label = { en: 'A file', fr: 'Un fichier' };
    const lookups = {
      file: { label, command: [process.execPath, '-e', says, '{what}'], what: '[a-z]+', until: 'version' },
    };
    writeFileSync(join(packs, 'lookups.yaml'), JSON.stringify({ lookups }));
    workspaces = new Workspaces(join(work, 'agreements.json'), { core: packs, packs }, changed);
    writeFileSync(join(root, 'Dockerfile'), 'FROM base\n');
    writeFileSync(join(root, 'tool.txt'), '1.0');
    const lookup = { by: 'file', what: 'tool', until: '2.0' };
    const words = {
      what: 'Pinned',
      files: ['Dockerfile'],
      why: 'None',
      remove: 'Take it',
      check: 'It is out',
    };
    await addWorkaround(project, { ...words, lookup }, () => {});
  };
  const looked = async () => {
    const all = await workspaces.workarounds(root);
    return Array.isArray(all) ? all[0]?.looked : undefined;
  };

  it('is looked up by itself before the project goes online, once the person has agreed', soon, async () => {
    await waits();
    await openStage(6);
    await workspaces.checklist(root);
    await vi.waitFor(async () => expect(await looked()).toMatchObject({ why: 'not-agreed' }), soon);
    const waiting = await workspaces.waiting(root);
    expect(waiting?.commands).toContainEqual([process.execPath, '-e', says, 'tool']);
    // Nothing moves in the project any more: their agreement alone has it looked up.
    await new Promise((done) => setTimeout(done, 500));
    expect(await workspaces.agree(root, waiting?.print ?? '')).toBe(true);
    await vi.waitFor(
      async () => expect(await looked()).toMatchObject({ state: 'in-place', said: '1.0' }),
      soon,
    );
  });

  /** The agent has stopped behind the look, that waits for the agreement of the person. */
  const stopsBehind = async (say: Say) => {
    await waits();
    await openStage(6);
    const label = { en: 'a', fr: 'b' };
    const boxes = [
      { id: 'looked-up', label, expects: { type: 'lookups' }, status: 'empty' },
      { id: 'version', label, expects: { type: 'version' }, status: 'empty' },
    ];
    const since = new Date().toISOString();
    writeFileSync(join(root, '.dummy-proof/stages/6.yaml'), JSON.stringify({ stage: 6, since, boxes }));
    workspaces.say = say;
    workspaces.hasAgent = () => true;
    await workspaces.checklist(root);
    await vi.waitFor(async () => expect(await looked()).toMatchObject({ why: 'not-agreed' }), soon);
    await note(project, 'SessionStart', { source: 'startup' });
    await note(project, 'UserPromptSubmit');
    await note(project, 'Stop');
    expect(await leftForAgent(project)).toEqual([]);
  };

  it(
    'is looked up again when the person asks, while the agent is told of the look before',
    soon,
    async () => {
      let again: Promise<unknown> | undefined;
      await stopsBehind(() => {
        writeFileSync(join(root, 'tool.txt'), '2.0');
        again ??= workspaces.lookUp(root);
        return true;
      });
      await workspaces.agree(root, (await workspaces.waiting(root))?.print ?? '');
      await vi.waitFor(() => expect(again).toBeDefined(), soon);
      expect(await again).toBe('kept');
      expect(await looked()).toMatchObject({ state: 'ready', said: '2.0' });
    },
  );

  it('has the agent go on, once what it was behind is looked up', soon, async () => {
    const say = vi.fn<Say>(() => true);
    await stopsBehind(say);
    // Nobody asks for the look: their agreement is enough.
    await workspaces.agree(root, (await workspaces.waiting(root))?.print ?? '');
    await vi.waitFor(() => expect(say).toHaveBeenCalledOnce(), soon);
    expect(say).toHaveBeenCalledExactlyOnceWith(root, { goOn: ['version'] }, undefined);
    // Looked up again, with the same answer: it has nothing more to do.
    await note(project, 'UserPromptSubmit');
    await note(project, 'Stop');
    expect(await workspaces.lookUp(root)).toBe('kept');
    await new Promise((done) => setTimeout(done, 300));
    expect(say).toHaveBeenCalledOnce();
  });

  it('is looked up when the person asks, and the agent is told what to do with one that can go', async () => {
    await waits();
    const say = vi.fn<Say>(() => true);
    workspaces.say = say;
    await workspaces.agree(root, (await workspaces.waiting(root))?.print ?? '');
    writeFileSync(join(root, 'tool.txt'), '2.0');
    // Asked twice, it is looked up once.
    const both = [workspaces.lookUp(root), workspaces.lookUp(root)];
    expect(await Promise.all(both)).toEqual(['kept', 'kept']);
    const told = readFileSync(join(root, '.dummy-proof/journal.jsonl'), 'utf8').match(/"looked-up"/g);
    expect(told).toHaveLength(1);
    expect(await looked()).toMatchObject({ state: 'ready', said: '2.0' });
    await note(project, 'UserPromptSubmit');
    await note(project, 'Stop');
    await workspaces.checkWorkaround(root, 'W-1', true);
    const one = { id: 'W-1', looked: { state: 'ready' } };
    expect(say.mock.lastCall?.[1]).toMatchObject({ workaround: one });
  });

  it('is asked of the agent once its turn is over, when the person asked in the middle of it', async () => {
    await waits();
    const say = vi.fn<Say>(() => true);
    workspaces.say = say;
    workspaces.hasAgent = () => true;
    await workspaces.checklist(root);
    await note(project, 'UserPromptSubmit');
    await workspaces.checkWorkaround(root, 'W-1', true);
    const asked = () => say.mock.calls.filter(([, message]) => 'workaround' in Object(message));
    expect(asked()).toEqual([]);
    await note(project, 'Stop');
    await vi.waitFor(() => expect(asked()).toHaveLength(1), soon);
  });
});

it('checks what the page sends for the starter kit', () => {
  const approval = { print: 'a', files: ['LICENSE'], holder: '' };
  expect(checkApproval(approval)).toEqual(approval);
  expect(checkApproval({ print: 'a', files: ['LICENSE'], more: 1 })).toEqual({
    print: 'a',
    files: ['LICENSE'],
  });
  for (const wrong of [undefined, { print: 'a' }, { print: 1, files: [] }, { print: 'a', files: [1] }]) {
    expect(() => checkApproval(wrong)).toThrow();
  }
  expect(() => checkWords(1)).toThrow();
  expect(() => checkWords('a'.repeat(10_001))).toThrow();
});

it('has the agent begin by itself only for what it has to ask, or to write', async () => {
  for (const field of ['conversation', 'documentsLanguage', 'codeLanguage', 'interfaceLanguages']) {
    expect(await workspaces.fill(root, field, 'en')).toBe('kept');
  }
  expect(await workspaces.fill(root, 'visibility', 'private')).toBe('kept');
  expect(await workspaces.fill(root, 'push', 'never')).toBe('kept');
  expect(await workspaces.firstLead(root)).toEqual({ skill: 'kickoff' });
  const state = join(root, '.dummy-proof/state.json');
  const before = readFileSync(state, 'utf8');
  writeFileSync(state, before.replace('"stage": 0', '"stage": 1'));
  copyFileSync(join(root, '.dummy-proof/stages/0.yaml'), join(root, '.dummy-proof/stages/1.yaml'));
  // Something is left for it to do there.
  expect(await workspaces.firstLead(root)).toEqual({ skill: 'planning' });
  writeFileSync(state, before.replace('"stage": 0', '"stage": 2'));
  copyFileSync(join(root, '.dummy-proof/stages/0.yaml'), join(root, '.dummy-proof/stages/2.yaml'));
  expect(await workspaces.firstLead(root)).toEqual({ skill: 'mockups' });
  writeFileSync(state, before.replace('"stage": 0', '"stage": 3'));
  copyFileSync(join(root, '.dummy-proof/stages/0.yaml'), join(root, '.dummy-proof/stages/3.yaml'));
  expect(await workspaces.firstLead(root)).toEqual({ skill: 'breakdown' });
  writeFileSync(state, before.replace('"stage": 0', '"stage": 4'));
  copyFileSync(join(root, '.dummy-proof/stages/0.yaml'), join(root, '.dummy-proof/stages/4.yaml'));
  expect(await workspaces.firstLead(root)).toEqual({ skill: 'batch' });
  writeFileSync(state, before.replace('"stage": 0', '"stage": 5'));
  expect(await workspaces.firstLead(root)).toBeUndefined();
  writeFileSync(state, before);
  expect(await workspaces.fill(root, 'license', 'MIT')).toBe('kept');
  expect(await workspaces.fill(root, 'purpose', 'sell')).toBe('kept');
  // The rest is beside the session, for the person: the agent has nothing to say of it.
  expect((await workspaces.identity(root))?.missing).toEqual([
    'name',
    'commit',
    'tag',
    'brand',
    'packs',
    'work',
  ]);
  // But for the brief, that it has read.
  expect(await workspaces.firstLead(root)).toEqual({ skill: 'kickoff' });
  mkdirSync(join(root, 'docs'), { recursive: true });
  writeFileSync(join(root, 'docs/history.md'), '# A clinic\n');
  await prove(project, { stage: 0 }, 'brief');
  expect(await workspaces.firstLead(root)).toBeUndefined();
});

it('says that a proof has started, to a panel that is open', async () => {
  await workspaces.checklist(root);
  const pause = () => new Promise((done) => setTimeout(done, 300));
  // Past the look that the app takes by itself, a second after it began to follow the project.
  await new Promise((done) => setTimeout(done, 1_200));
  // The system tells what was written before in its own time.
  do {
    changed.mockClear();
    await pause();
  } while (changed.mock.calls.length > 0);
  writeFileSync(join(root, '.dummy-proof/proofs/raw/other.txt'), '');
  await pause();
  expect(changed).not.toHaveBeenCalled();
  writeFileSync(join(root, '.dummy-proof/proofs/raw/running.json'), '{}');
  await vi.waitFor(() => expect(changed).toHaveBeenCalledWith(root), soon);
});

it('keeps what the agent did not take for the next time', async () => {
  const say = vi.fn<Say>(() => false);
  workspaces.say = say;
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  const [id = ''] = await ask(project, [question]);
  await workspaces.rule(root, [{ id, answer: 'Beta' }]);
  expect(say).toHaveBeenCalled();
  expect((await workspaces.asked(root)).isHeld).toBe(true);
  say.mockReturnValue(true);
  await note(project, 'Stop');
  await vi.waitFor(async () => expect((await workspaces.asked(root)).isHeld).toBe(false), soon);
});

/** The project at its development, in a repository, with batches that each ask for a file and for their commit. */
async function developing(ids: string[]): Promise<(...args: string[]) => string> {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  git('init', '-q');
  for (const [key, value] of [
    ['user.name', 'a'],
    ['user.email', 'a@example.org'],
    ['commit.gpgsign', 'false'],
    ['maintenance.auto', 'false'],
  ] as const)
    git('config', key, value);
  const list = ids.map((id) => ({ id, adr: `docs/adr/${id}.md`, tests: ['It opens'] }));
  await planBatches(project, list);
  copyFileSync(join(root, '.dummy-proof/stages/0.yaml'), join(root, '.dummy-proof/stages/4.yaml'));
  const state = join(root, '.dummy-proof/state.json');
  writeFileSync(state, JSON.stringify({ ...JSON.parse(readFileSync(state, 'utf8')), stage: 4 }));
  git('add', '-A');
  git('commit', '-qm', 'Start');
  await noteStrays(project);
  return git;
}
/** Every box of the batch is let go, but for the commit, that is made. */
async function commitBatch(
  batch: string,
  git: (...args: string[]) => string,
  proves = () => prove(project, { batch }, 'commit'),
): Promise<void> {
  mkdirSync(join(root, 'src'), { recursive: true });
  writeFileSync(join(root, `src/${batch}.js`), `${batch}\n`);
  for (const { id, expects } of (await gateOf(project, { batch })).boxes)
    if (expects.type !== 'commit') await waive(project, { batch }, id, 'Not this time');
  git('add', '-A');
  git('commit', '-qm', `The batch ${batch}`);
  expect(await proves()).toMatchObject({ passed: true });
}
const batchesOf = async () =>
  Object.fromEntries((await readState(project)).batches.map(({ id, status }) => [id, status]));

it('has a range of batches follow each other, once the turn of the agent is over', async () => {
  const git = await developing(['base', 'slots', 'booking']);
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  expect(await workspaces.asked(root)).toMatchObject({ isToStart: true });
  expect((await workspaces.records(root, []))?.course).toEqual({ next: [], again: [], returns: {} });
  // Nothing is at work: the agent has nothing to begin with.
  expect(await workspaces.firstLead(root)).toBeUndefined();
  expect(await workspaces.runBatches(root, ['base', 'slots'])).toBe('kept');
  expect(say.mock.calls.map(([, message]) => message)).toEqual([{ skill: 'batch' }]);
  expect((await workspaces.records(root, []))?.course).toEqual({
    working: 'base',
    next: ['slots'],
    again: [],
    returns: {},
  });
  expect((await workspaces.asked(root)).isToStart).toBeUndefined();
  expect(await workspaces.firstLead(root)).toEqual({ skill: 'batch' });
  // One at a time.
  expect(await workspaces.runBatches(root, ['booking'])).toBe('changed');

  await note(project, 'UserPromptSubmit');
  await commitBatch('base', git);
  await new Promise((done) => setTimeout(done, 400));
  // In the middle of its turn, nothing goes on under it.
  expect(await batchesOf()).toMatchObject({ base: 'gate-ready', slots: 'todo' });
  await note(project, 'Stop');
  await vi.waitFor(
    async () => expect(await batchesOf()).toMatchObject({ base: 'done', slots: 'in-progress' }),
    soon,
  );
  await vi.waitFor(() => expect(say).toHaveBeenCalledTimes(2), soon);
  expect(say.mock.calls.at(-1)?.[1]).toEqual({ skill: 'batch' });

  await note(project, 'UserPromptSubmit');
  await commitBatch('slots', git);
  await note(project, 'Stop');
  await vi.waitFor(
    async () => expect(await batchesOf()).toMatchObject({ slots: 'done', booking: 'todo' }),
    soon,
  );
  await vi.waitFor(async () => expect(await workspaces.asked(root)).toMatchObject({ isToStart: true }), soon);
  // The range is over: the person starts the next one.
  await new Promise((done) => setTimeout(done, 300));
  expect(say).toHaveBeenCalledTimes(2);
  expect(git('tag', '--list').trim().split('\n')).toEqual([
    'dummy-proof/batch-base',
    'dummy-proof/batch-slots',
  ]);
});

it('has the next batch start when the turn ends while the app looks at the gate', async () => {
  const git = await developing(['base', 'slots']);
  // The app reads a gate by itself when it signs. What was there before is taken on by the person.
  const keys = installation();
  useKeys(keys);
  onTestFinished(() => useKeys(undefined));
  await answerStrangers(project, { print: (await strangersOf(project))?.print ?? '', isTaken: true });
  workspaces.say = () => true;
  workspaces.hasAgent = () => true;
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  expect(await workspaces.runBatches(root, ['base', 'slots'])).toBe('kept');
  await note(project, 'UserPromptSubmit');
  // Past the look that the app takes by itself, a second after it began to follow the project.
  await new Promise((done) => setTimeout(done, 1_200));
  // It has seen the agent at work, and takes a while to say so: the end of the turn comes meanwhile, and nothing after it.
  const looks = vi.spyOn(workspaces as unknown as { isToWait: () => Promise<boolean> }, 'isToWait');
  looks.mockImplementationOnce(async () => {
    await note(project, 'Stop');
    await new Promise((done) => setTimeout(done, 500));
    return true;
  });
  await commitBatch('base', git, async () => {
    // As the agent does it, that has no key: the app has to read it again.
    useKeys({ key: keys.key });
    try {
      return await prove(project, { batch: 'base' }, 'commit');
    } finally {
      useKeys(keys);
    }
  });
  await vi.waitFor(
    async () => expect(await batchesOf()).toMatchObject({ base: 'done', slots: 'in-progress' }),
    soon,
  );
  expect(looks).toHaveBeenCalled();
});

it('leads the agent once it has started, when the person was faster than it', async () => {
  await developing(['base', 'slots']);
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  await workspaces.starting(root);
  expect(await workspaces.runBatches(root, ['base'])).toBe('kept');
  await new Promise((done) => setTimeout(done, 300));
  expect(say).not.toHaveBeenCalled();
  await note(project, 'SessionStart', { source: 'startup' });
  await vi.waitFor(() => expect(say).toHaveBeenCalled(), soon);
  // Once, whatever happens next.
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop');
  await new Promise((done) => setTimeout(done, 300));
  expect(say.mock.calls.map(([, message]) => message)).toEqual([{ skill: 'batch' }]);
});

it('leads the agent once, when two changes are seen before the first one is answered', async () => {
  await developing(['base', 'slots']);
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  await workspaces.starting(root);
  expect(await workspaces.runBatches(root, ['base'])).toBe('kept');
  await note(project, 'SessionStart', { source: 'startup' });
  const { speak } = workspaces as unknown as { speak(path: string): void };
  for (let i = 0; i < 2; i++) speak.call(workspaces, root);
  await vi.waitFor(() => expect(say).toHaveBeenCalled(), soon);
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop');
  await new Promise((done) => setTimeout(done, 600));
  expect(say.mock.calls.map(([, message]) => message)).toEqual([{ skill: 'batch' }]);
});

it('starts the batch that waited for an answer, when the agent never took that answer', async () => {
  const [id = ''] = await ask(project, [question]);
  await developing(['base']);
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  await workspaces.starting(root);
  await started();
  const later = setTimeout;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    expect(await workspaces.rule(root, [{ id, answer: 'Alpha' }])).toBe('kept');
    expect(await workspaces.runBatches(root, ['base'])).toBe('kept');
    // The last change of the files is seen before the minute is over, and starts nothing.
    for (let i = 0; i < 4; i++) {
      await new Promise((done) => later(done, 200));
      vi.advanceTimersByTime(5_000);
    }
    await new Promise((done) => later(done, 300));
    expect(await readState(project)).toMatchObject({ next: ['base'] });
    vi.advanceTimersByTime(40_000);
  } finally {
    vi.useRealTimers();
  }
  await vi.waitFor(() => expect(say.mock.calls.at(-1)?.[1]).toEqual({ skill: 'batch' }), soon);
  expect((await readState(project)).batch).toBe('base');
});

it('has a batch wait for the answers that the agent does not know yet, even when it is still starting', async () => {
  const [id = ''] = await ask(project, [question]);
  await developing(['base', 'slots']);
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  await workspaces.starting(root);
  expect(await workspaces.rule(root, [{ id, answer: 'Alpha' }])).toBe('kept');
  expect(await workspaces.runBatches(root, ['base'])).toBe('kept');
  expect(await readState(project)).toMatchObject({ next: ['base'] });
  await started();
  await vi.waitFor(() => expect(say).toHaveBeenCalledOnce(), soon);
  await note(project, 'UserPromptSubmit');
  expect((await readState(project)).batch).toBeUndefined();
  await note(project, 'Stop');
  await vi.waitFor(() => expect(say).toHaveBeenCalledTimes(2), soon);
  expect((await readState(project)).batch).toBe('base');
  const told = say.mock.calls.map(([, message]) => message);
  expect(told).toEqual([[expect.objectContaining({ id })], { skill: 'batch' }]);
});

it('has no agent begin when all that is left waits for the person', async () => {
  await developing(['base']);
  expect(await workspaces.runBatches(root, ['base'])).toBe('kept');
  expect(await workspaces.firstLead(root)).toEqual({ skill: 'batch' });
  const place = { batch: 'base' };
  const { boxes } = await gateOf(project, place);
  const box = boxes.find(({ status, expects }) => status === 'empty' && expects.type !== 'signature');
  await requestWaiver(project, place, box?.id ?? '', 'There is no such tool here');
  expect(await workspaces.firstLead(root)).toBeUndefined();
});

/** What the plugin writes of an agent that starts, and that reads what they answered. */
const started = async () => {
  const answers = (await untold(project)).map(({ id }) => id);
  await note(project, 'SessionStart', { source: 'startup', answers });
};

it('has the agent begin with the answers that it only read as it started', async () => {
  await openStage(1);
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  const [before = '', meanwhile = ''] = await ask(project, [
    question,
    { ...question, text: 'Which colour?' },
  ]);
  // The app was closed before the agent was told of the first answer. The second question still waits.
  expect(await workspaces.rule(root, [{ id: before, answer: 'Alpha' }])).toBe('kept');
  await workspaces.starting(root);
  expect(await workspaces.firstLead(root)).toBeUndefined();
  expect(await workspaces.rule(root, [{ id: meanwhile, answer: 'Beta' }])).toBe('kept');
  await started();
  await vi.waitFor(() => expect(say).toHaveBeenCalled(), soon);
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop');
  await new Promise((done) => setTimeout(done, 300));
  const both = [before, meanwhile].map((id) => expect.objectContaining({ id }));
  expect(say).toHaveBeenCalledExactlyOnceWith(root, both, undefined);
});

it('tells no answer again to an agent that the person had begin with a message of their own', async () => {
  await openStage(1);
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  let isWriting = true;
  workspaces.isWriting = () => isWriting;
  const [id = ''] = await ask(project, [question]);
  expect(await workspaces.rule(root, [{ id, answer: 'Alpha' }])).toBe('kept');
  await workspaces.starting(root);
  await started();
  await note(project, 'UserPromptSubmit');
  isWriting = false;
  await note(project, 'Stop');
  await new Promise((done) => setTimeout(done, 700));
  expect(say).not.toHaveBeenCalled();
});

it('has the next batch wait until the person is done writing to the agent', async () => {
  await developing(['base', 'slots']);
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  let isWriting = true;
  workspaces.isWriting = () => isWriting;
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  expect(await workspaces.runBatches(root, ['base'])).toBe('kept');
  await new Promise((done) => setTimeout(done, 300));
  expect(await batchesOf()).toMatchObject({ base: 'in-progress' });
  expect(say).not.toHaveBeenCalled();
  isWriting = false;
  await vi.waitFor(() => expect(say).toHaveBeenCalled(), soon);
  await new Promise((done) => setTimeout(done, 700));
  expect(say.mock.calls.map(([, message]) => message)).toEqual([{ skill: 'batch' }]);
});

it('holds a range for the answer of the person, that the agent reads first', async () => {
  const git = await developing(['base', 'slots']);
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  await workspaces.runBatches(root, ['base', 'slots']);
  await note(project, 'UserPromptSubmit');
  await commitBatch('base', git);
  const [id = ''] = await ask(project, [question]);
  await note(project, 'Stop');
  await vi.waitFor(async () => expect(await batchesOf()).toEqual({ base: 'done', slots: 'todo' }), soon);
  // It is not theirs to start: it goes on by itself after their answer.
  expect((await workspaces.asked(root)).isToStart).toBeUndefined();
  await workspaces.rule(root, [{ id, answer: 'Beta' }]);
  expect(say.mock.calls.at(-1)?.[1]).toMatchObject([{ ruling: { answer: 'Beta' } }]);
  await note(project, 'UserPromptSubmit');
  await new Promise((done) => setTimeout(done, 300));
  expect(await batchesOf()).toMatchObject({ slots: 'todo' });
  await note(project, 'Stop');
  await vi.waitFor(async () => expect(await batchesOf()).toMatchObject({ slots: 'in-progress' }), soon);
  await vi.waitFor(() => expect(say.mock.calls.at(-1)?.[1]).toEqual({ skill: 'batch' }), soon);
});

it('ends a range where the person says, and has the last batch lead to the end of the stage', async () => {
  const git = await developing(['base', 'slots']);
  // Without an agent, the batches go on all the same: the next one starts with the skill.
  await workspaces.runBatches(root, ['base', 'slots']);
  expect(await workspaces.stopAfter(root)).toBe('kept');
  await commitBatch('base', git);
  await vi.waitFor(async () => expect(await batchesOf()).toEqual({ base: 'done', slots: 'todo' }), soon);
  await workspaces.runBatches(root, ['slots']);
  await commitBatch('slots', git);
  await vi.waitFor(async () => expect(await batchesOf()).toEqual({ base: 'done', slots: 'done' }), soon);
  // The boxes of the stage are for the agent to prove.
  expect(await workspaces.firstLead(root)).toEqual({ skill: 'batch' });
});

it('starts the batches of the person after the turn of the agent, and not under it', async () => {
  await developing(['base', 'slots']);
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  // It writes what follows from a change of decision, and makes a commit of its own.
  await note(project, 'UserPromptSubmit');
  expect(await workspaces.runBatches(root, ['base', 'slots'])).toBe('kept');
  await new Promise((done) => setTimeout(done, 300));
  expect(await batchesOf()).toEqual({ base: 'todo', slots: 'todo' });
  expect((await workspaces.records(root, []))?.course).toMatchObject({ next: ['base', 'slots'] });
  expect((await workspaces.asked(root)).isToStart).toBeUndefined();
  expect(say).not.toHaveBeenCalled();
  await note(project, 'Stop');
  await vi.waitFor(() => expect(say).toHaveBeenCalled(), soon);
  expect(say.mock.calls.map(([, message]) => message)).toEqual([{ skill: 'batch' }]);
  expect(await batchesOf()).toEqual({ base: 'in-progress', slots: 'todo' });
});

it('has a change of decision wait for the person, and tells the agent once they accept it', async () => {
  const git = await developing(['base', 'slots']);
  await workspaces.runBatches(root, ['base']);
  await commitBatch('base', git);
  await vi.waitFor(async () => expect(await batchesOf()).toMatchObject({ base: 'done' }), soon);
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  await note(project, 'Stop');
  const path = 'docs/adr/0009-zones.md';
  const lines = ['Supersedes', 'Adds', 'Drops', 'Specs'].map((line) => `- **${line}**: nothing\n`).join('');
  mkdirSync(join(root, 'docs/adr'), { recursive: true });
  writeFileSync(join(root, path), `# Zones\n\n- **Status**: Proposed\n${lines}- **Reopens**: \`base\`\n`);
  expect(await workspaces.asked(root)).toMatchObject({ toChange: 1, toAccept: 0 });
  const board = await workspaces.records(root, []);
  expect(board).toMatchObject({ isAtWork: false, changes: [{ path, reopens: ['base'], problems: [] }] });
  expect(board?.changes[0]).not.toHaveProperty('batches');
  expect(await workspaces.acceptRecords(root, { [path]: 'another' })).toBe('changed');
  expect(await workspaces.refuseChange(root, { [path]: 'another' }, 'No')).toBe('changed');
  expect(await workspaces.refuseChange(root, { [path]: board?.changes[0]?.print ?? '' }, ' ')).toBe(
    'damaged',
  );
  expect(say).not.toHaveBeenCalled();
  // Refused, another one waits under the next number.
  const other = 'docs/adr/0008-days.md';
  writeFileSync(join(root, other), readFileSync(join(root, path), 'utf8'));
  const print = (await workspaces.records(root, []))?.changes.find((one) => one.path === other)?.print ?? '';
  expect(await workspaces.refuseChange(root, { [other]: print }, 'Not now')).toBe('kept');
  expect(say.mock.calls.at(-1)?.[1]).toMatchObject([{ refused: { record: other, reason: 'Not now' } }]);
  expect(await workspaces.asked(root)).toMatchObject({ toChange: 1 });
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop');
  expect(await workspaces.acceptRecords(root, { [path]: board?.changes[0]?.print ?? '' })).toBe('kept');
  expect(say.mock.calls.at(-1)?.[1]).toMatchObject([{ change: { record: path, reopened: ['base'] } }]);
  expect((await workspaces.records(root, []))?.course).toMatchObject({ again: ['base'] });
  expect(await workspaces.asked(root)).toMatchObject({ toChange: 0, isToStart: true });
  // What nobody makes any more is not waited for.
  const state = join(root, '.dummy-proof/state.json');
  writeFileSync(
    state,
    readFileSync(state, 'utf8').replace('"reopened"', '"dropped"').replace('"todo"', '"done"'),
  );
  expect((await workspaces.asked(root)).isToStart).toBeUndefined();
});

it('returns to a batch as the person saw it, not under the agent, and tells it', async () => {
  const git = await developing(['base', 'slots']);
  await workspaces.runBatches(root, ['base', 'slots']);
  await commitBatch('base', git);
  await vi.waitFor(async () => expect(await batchesOf()).toMatchObject({ slots: 'in-progress' }), soon);
  await commitBatch('slots', git);
  await vi.waitFor(async () => expect(await batchesOf()).toMatchObject({ slots: 'done' }), soon);
  expect((await workspaces.records(root, []))?.course).toEqual({
    next: [],
    again: [],
    returns: { base: ['slots'] },
  });
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  await workspaces.starting(root);
  await note(project, 'UserPromptSubmit');
  expect(await workspaces.returnTo(root, 'base', ['slots'])).toBe('agent');
  await note(project, 'Stop');
  expect(await workspaces.returnTo(root, 'base', [])).toBe('changed');
  writeFileSync(join(root, 'src/more.js'), 'more\n');
  expect(await workspaces.returnTo(root, 'base', ['slots'])).toBe('not-committed');
  rmSync(join(root, 'src/more.js'));
  expect(say).not.toHaveBeenCalled();
  expect(await workspaces.returnTo(root, 'base', ['slots'])).toBe('kept');
  expect(say.mock.calls.at(-1)?.[1]).toEqual({ returned: { batch: 'base', undone: ['slots'] } });
  expect(existsSync(join(root, 'src/slots.js'))).toBe(false);
  expect(git('log', '-1', '--format=%s').trim()).toBe('Return to batch base');
  expect(await batchesOf()).toEqual({ base: 'done', slots: 'todo' });
});

it('shows a file that looks like it holds a key, and lets it go as it is', async () => {
  // In two parts: what looks for keys in this repository would find one.
  const key = `ghp${'_'}${'a1B2'.repeat(9)}`;
  execFileSync('git', ['init', '-q'], { cwd: root });
  writeFileSync(join(root, 'a.md'), `It answers ${key}\n`);
  const id = await requestWaiver(project, { stage: 0 }, 'a.md', 'It is a sample');
  const { waiting } = await workspaces.asked(root);
  expect(waiting).toMatchObject([{ id, waiver: { file: 'a.md', files: ['a.md'], secret: ['a.md:1'] } }]);
  expect(JSON.stringify(waiting)).not.toContain(key);
  expect(await workspaces.answerWaiver(root, id, '', 'It is a sample')).toBe('kept');
  expect((await workspaces.asked(root)).waiting).toEqual([]);
});

it('tells once what happens in a project, by the word that says the most', async () => {
  const heard = vi.fn();
  workspaces.ring = heard;
  // What happened before the person opened it is no news.
  await note(project, 'StopFailure');
  await workspaces.asked(root);
  await new Promise((done) => setTimeout(done, 300));
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop');
  await vi.waitFor(() => expect(heard).toHaveBeenCalledTimes(1), soon);
  expect(heard).toHaveBeenLastCalledWith(root, 'turn');
  await note(project, 'UserPromptSubmit');
  await note(project, 'PermissionRequest');
  await note(project, 'StopFailure');
  await vi.waitFor(() => expect(heard).toHaveBeenCalledTimes(2), soon);
  expect(heard).toHaveBeenLastCalledWith(root, 'blocked');
  await new Promise((done) => setTimeout(done, 900));
  expect(heard).toHaveBeenCalledTimes(2);
  // The end of a turn, with something that only they can give: it waits for them.
  await ask(project, [question]);
  await vi.waitFor(() => expect(heard).toHaveBeenCalledTimes(3), soon);
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop');
  await vi.waitFor(() => expect(heard).toHaveBeenCalledTimes(4), soon);
  expect(heard.mock.calls.slice(2)).toEqual([
    [root, 'waits'],
    [root, 'waits'],
  ]);
});

it('starts a session again when nothing of it is lost, and never under the agent', async () => {
  const act = vi.fn(async () => {});
  const isStarted = async () => {
    const isFree = await workspaces.isFree(root);
    const [before] = [act.mock.calls.length];
    expect(await workspaces.startAgain(root, act)).toBe(isFree);
    expect(act.mock.calls.length - before).toBe(isFree ? 1 : 0);
    return isFree;
  };
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  // None runs.
  expect(await isStarted()).toBe(false);
  workspaces.hasAgent = () => true;
  expect(await isStarted()).toBe(true);
  // Nothing was said yet.
  expect(act).toHaveBeenLastCalledWith('new');
  for (const [event, about, isFree] of [
    ['UserPromptSubmit', {}, false],
    ['PermissionRequest', {}, false],
    ['Stop', { running: 0 }, true],
    ['Stop', { running: 1 }, false],
    ['Stop', { running: 0 }, true],
    ['SubagentStart', {}, false],
    ['SubagentStop', {}, true],
    ['SessionEnd', {}, false],
  ] as const) {
    await note(project, event, about);
    expect(await isStarted(), event).toBe(isFree);
  }
  expect(act).toHaveBeenLastCalledWith('resume');
  // A message of the app is on its way: the agent works, before it says so.
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'resume' });
  workspaces.say = () => true;
  const [id = ''] = await ask(project, [question]);
  expect(await workspaces.rule(root, [{ id, answer: 'Beta' }])).toBe('kept');
  await vi.waitFor(async () => expect(await workspaces.isFree(root)).toBe(false), soon);
});

it('has the agent start again when the stage asks for something else, and leads it once', async () => {
  // As the app does it: the session that comes is starting before the answer, and nobody asks for another one meanwhile.
  const starts = async () => {
    await workspaces.starting(root);
    return true;
  };
  const again = vi.fn(async (_: string, stage: number) => stage === 1 && starts());
  Object.assign(workspaces, { again, isDue: () => true });
  const say = vi.fn(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  const led = () => say.mock.calls.map(([, message]: unknown[]) => message);
  await workspaces.asked(root);
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  await note(project, 'UserPromptSubmit');
  const state = join(root, '.dummy-proof/state.json');
  const at = (stage: number) => {
    if (stage !== 0)
      copyFileSync(join(root, '.dummy-proof/stages/0.yaml'), join(root, `.dummy-proof/stages/${stage}.yaml`));
    writeFileSync(state, readFileSync(state, 'utf8').replace(/"stage": \d/, `"stage": ${stage}`));
  };
  const lead = () => (workspaces as unknown as { lead(path: string): Promise<void> }).lead(root);

  // At work, it is not cut: it is looked at once its turn is over.
  at(1);
  await lead();
  expect(again).not.toHaveBeenCalled();
  await note(project, 'Stop', { running: 0 });
  await vi.waitFor(() => expect(again).toHaveBeenCalledExactlyOnceWith(root, 1, 'resume'), soon);
  // The one that comes is led once it reads a message, and nothing was typed in the one that left.
  await new Promise((done) => setTimeout(done, 300));
  expect(led()).toEqual([]);
  again.mockImplementation(async () => false);
  await note(project, 'SessionStart', { source: 'resume' });
  await vi.waitFor(() => expect(led()).toEqual([{ skill: 'planning' }]), soon);

  // Something goes on beside it, or the person writes: nothing of that is lost.
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop', { running: 1 });
  again.mockClear();
  await lead();
  expect(again).not.toHaveBeenCalled();
  // It is due: it starts again when what went on is over, and goes on with the stage without leading it once more.
  say.mockClear();
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop', { running: 1 });
  await new Promise((done) => setTimeout(done, 300));
  expect(again).not.toHaveBeenCalled();
  await note(project, 'UserPromptSubmit');
  await new Promise((done) => setTimeout(done, 300));
  expect(again).not.toHaveBeenCalled();
  await note(project, 'Stop', { running: 0 });
  await vi.waitFor(() => expect(again).toHaveBeenCalledExactlyOnceWith(root, 1, 'resume'), soon);
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop', { running: 0 });
  await new Promise((done) => setTimeout(done, 300));
  expect(again).toHaveBeenCalledOnce();
  expect(led()).toEqual([]);
  again.mockClear();
  let isWriting = true;
  workspaces.isWriting = () => isWriting;
  await lead();
  expect(again).not.toHaveBeenCalled();
  isWriting = false;
  await vi.waitFor(() => expect(again).toHaveBeenCalledOnce(), soon);
  // One that cannot start again is led all the same.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop', { running: 0 });
  again.mockRejectedValue(new Error('gone'));
  say.mockClear();
  await lead();
  expect(led()).toEqual([{ skill: 'planning' }]);

  // The agent leads nothing there, and it is the person who talks to it.
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop', { running: 0 });
  again.mockReset().mockImplementation(starts);
  say.mockClear();
  at(5);
  await lead();
  expect(again).toHaveBeenCalledExactlyOnceWith(root, 5, 'resume');
  await note(project, 'SessionStart', { source: 'resume' });
  await new Promise((done) => setTimeout(done, 300));
  expect(led()).toEqual([]);
  // They were writing when it began: it is due there too.
  again.mockClear();
  isWriting = true;
  await lead();
  isWriting = false;
  expect(again).not.toHaveBeenCalled();
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop', { running: 0 });
  await vi.waitFor(() => expect(again).toHaveBeenCalledExactlyOnceWith(root, 5, 'resume'), soon);
});

it('does not cut the agent that takes a message of the person as its turn ends', async () => {
  const again = vi.fn(async () => true);
  const say = vi.fn(() => true);
  let isDue = true;
  Object.assign(workspaces, { again, isDue: () => isDue, hasAgent: () => true, say });
  await workspaces.asked(root);
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  await note(project, 'UserPromptSubmit');
  const lead = () => (workspaces as unknown as { lead(path: string): Promise<void> }).lead(root);
  await lead();
  // The person typed it during this turn: the agent takes it a moment after the end.
  await note(project, 'Stop', { running: 0 });
  await new Promise((done) => setTimeout(done, 400));
  await note(project, 'UserPromptSubmit');
  await new Promise((done) => setTimeout(done, 1_500));
  expect(again).not.toHaveBeenCalled();
  // It has answered: nothing would be lost any more.
  await note(project, 'Stop', { running: 0 });
  await vi.waitFor(() => expect(again).toHaveBeenCalledExactlyOnceWith(root, 0, 'resume'), soon);
  expect(say).not.toHaveBeenCalled();
  // With the same model, nobody waits for anything.
  isDue = false;
  await note(project, 'SessionStart', { source: 'resume' });
  await vi.waitFor(() => expect(say).toHaveBeenCalledOnce(), { timeout: 800 * patience, interval: 20 });
  expect(again).toHaveBeenCalledOnce();
});

it('leads a stage that was signed while its agent waits for the person to approve what holds it', async () => {
  const say = vi.fn(() => true);
  let isHeldBack = true;
  Object.assign(workspaces, { hasAgent: () => true, isHeldBack: () => isHeldBack, say });
  const lead = () => (workspaces as unknown as { lead(path: string): Promise<void> }).lead(root);
  await workspaces.asked(root);
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  await lead();
  expect(say).not.toHaveBeenCalled();
  // They approved it: its conversation goes on, and the stage is led there.
  isHeldBack = false;
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'resume' });
  await vi.waitFor(() => expect(say).toHaveBeenCalledOnce(), soon);

  // The one that starts with it is not told twice.
  isHeldBack = true;
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop', { running: 0 });
  await lead();
  // What the end of the turn has the app do is over.
  await new Promise((done) => setTimeout(done, 400 * patience));
  expect(await workspaces.firstLead(root)).toEqual({ skill: 'kickoff' });
  isHeldBack = false;
  say.mockClear();
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  await new Promise((done) => setTimeout(done, 400));
  expect(say).not.toHaveBeenCalled();
});

it('begins another conversation with the model of the stage when nothing was said in this one', async () => {
  const again = vi.fn(async () => true);
  Object.assign(workspaces, { again, isDue: () => true, hasAgent: () => true, say: () => true });
  await workspaces.starting(root);
  await note(project, 'SessionStart', { source: 'startup' });
  await (workspaces as unknown as { lead(path: string): Promise<void> }).lead(root);
  expect(again).toHaveBeenCalledExactlyOnceWith(root, 0, 'new');
});

it('follows no more a project that is closed while the app reads what has changed in it', async () => {
  const heard = vi.fn();
  workspaces.ring = heard;
  await workspaces.asked(root);
  changed.mockClear();
  changed.mockImplementationOnce((path) => workspaces.leave(path));
  await vi.waitFor(() => expect(changed).toHaveBeenCalled(), soon);
  await new Promise((done) => setTimeout(done, 300 * patience));
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop');
  await new Promise((done) => setTimeout(done, 1_200 * patience));
  expect(heard).not.toHaveBeenCalled();
  // They come back to it.
  await workspaces.asked(root);
  await new Promise((done) => setTimeout(done, 300 * patience));
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop');
  await vi.waitFor(() => expect(heard).toHaveBeenCalled(), soon);
});

it('tells nothing of a project that the person has just closed', async () => {
  const heard = vi.fn();
  workspaces.ring = heard;
  await workspaces.asked(root);
  await new Promise((done) => setTimeout(done, 300));
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop');
  // Heard, and not told yet: several things can happen at once.
  await new Promise((done) => setTimeout(done, 400));
  expect(heard).not.toHaveBeenCalled();
  workspaces.leave(root);
  await new Promise((done) => setTimeout(done, 900));
  expect(heard).not.toHaveBeenCalled();
});

it('has the gates in option of a project, and which ones are on', async () => {
  expect(await workspaces.gates(root)).toEqual([{ name: 'secrets', isOn: true }]);
  expect(await workspaces.fill(root, 'gates', 'none')).toBe('kept');
  expect(await workspaces.gates(root)).toEqual([{ name: 'secrets', isOn: false }]);
  expect(await workspaces.fill(root, 'gates', 'secrets')).toBe('kept');
  expect(await workspaces.gates(root)).toEqual([{ name: 'secrets', isOn: true }]);
  // Written by hand with a slip, it is still there, and can be put right here.
  const sheet = join(root, '.dummy-proof/project.yaml');
  writeFileSync(sheet, readFileSync(sheet, 'utf8').replace(/^gates:.*(\n +- .*)*/m, 'gates: [secret]'));
  expect(await workspaces.gates(root)).toEqual([{ name: 'secrets', isOn: true }]);
  expect(await workspaces.fill(root, 'gates', 'secrets')).toBe('kept');
  // With a slip in its name, the person would believe that it is on.
  expect(await workspaces.fill(root, 'gates', 'secret')).toBe('damaged');
  const asked = { ...question, options: ['secret', 'none'], recommended: 'none', field: 'gates' as const };
  const [id = ''] = await ask(project, [asked]);
  // Answered with it, their words are kept for the agent, and no gate is on by them.
  expect(await workspaces.rule(root, [{ id, answer: 'secret' }])).toBe('kept');
  expect(await rulingsOf(project)).toMatchObject([{ answer: 'secret', wordsFor: 'gates' }]);
  expect(await workspaces.gates(root)).toEqual([{ name: 'secrets', isOn: true }]);
  const [again = ''] = await ask(project, [asked]);
  expect(await workspaces.rule(root, [{ id: again, answer: 'none' }])).toBe('kept');
  expect(await workspaces.gates(root)).toEqual([{ name: 'secrets', isOn: false }]);
});

it('says which of several answers is refused, and keeps none of them', async () => {
  const asked = { ...question, options: ['en', 'fr'], recommended: 'en', field: 'conversation' as const };
  const [one = '', two = ''] = await ask(project, [question, asked]);
  const answers = (language: string) => [
    { id: one, answer: 'Alpha' },
    { id: two, answer: language },
  ];
  const key = `ghp${'_'}${'a1B2'.repeat(9)}`;
  expect(await workspaces.rule(root, answers(key))).toEqual({ question: two, why: 'secret' });
  expect(await rulingsOf(project)).toEqual([]);
  expect(await workspaces.rule(root, answers('French'))).toBe('kept');
  expect(await rulingsOf(project)).toMatchObject([{ answer: 'Alpha' }, { answer: 'French' }]);
});

it('keeps no gate in option that would leave the project without its lists', async () => {
  const its = join(work, 'packs/lamp');
  mkdirSync(join(its, 'gates'), { recursive: true });
  writeFileSync(
    join(its, 'pack.yaml'),
    'format: 1\nname: lamp\nversion: "1"\nlanguages: [en]\ndescription: { en: Lamps }\n',
  );
  const lost = { id: 'late', label: { en: 'Late' }, expects: { type: 'signature' }, before: 'nowhere' };
  writeFileSync(join(its, 'gates/late.yaml'), JSON.stringify({ stages: { 6: [lost] } }));
  expect(await workspaces.fill(root, 'packs', 'lamp')).toBe('kept');
  expect(await workspaces.fill(root, 'gates', 'late')).toBe('damaged');
  const asked = { ...question, options: ['late', 'none'], recommended: 'none', field: 'gates' as const };
  const [id = ''] = await ask(project, [asked]);
  expect(await workspaces.rule(root, [{ id, answer: 'late' }])).toBe('kept');
  expect(await rulingsOf(project)).toMatchObject([{ answer: 'late', wordsFor: 'gates' }]);
  const { stages } = await packsOf(project, { core, packs: join(work, 'packs') });
  expect(stages).toHaveLength(8);
});

it('shows a waiver with what failed, and takes the decision for that proof only', async () => {
  const id = await requestWaiver(project, { stage: 0 }, 'brief', 'There is no brief');
  const old = (await prove(project, { stage: 0 }, 'brief')).at;
  await new Promise((done) => setTimeout(done, 5));
  await prove(project, { stage: 0 }, 'brief');
  const [one] = (await workspaces.asked(root)).waiting;
  expect(one).toMatchObject({
    id,
    waiver: { why: 'There is no brief', box: { id: 'brief', last: { reason: 'no-file' } } },
  });
  expect(await workspaces.answerWaiver(root, id, old, 'Fine')).toBe('changed');
  const last = (await workspaces.checklist(root))?.boxes[0]?.last?.at ?? '';
  const key = `ghp_${'aB3dE5fG7h'.repeat(4)}`;
  expect(await workspaces.answerWaiver(root, id, last, `It is ${key}`)).toBe('secret');
  expect(await workspaces.answerWaiver(root, id, last, 'Fine')).toBe('kept');
  expect((await workspaces.checklist(root))?.boxes[0]).toMatchObject({
    status: 'waived',
    waiver: { reason: 'Fine' },
  });
  expect((await workspaces.asked(root)).waiting).toEqual([]);
});

it('says where the project is, and knows whether its agent is there', async () => {
  await workspaces.starting(root);
  await note(project, 'UserPromptSubmit');
  // What was written of an agent that is gone says nothing of now.
  expect(await workspaces.where(root)).toMatchObject({ status: 'waiting', for: 'agent' });
  workspaces.hasAgent = (path) => path === root;
  expect(await workspaces.where(root)).toMatchObject({ status: 'working', boxes: [{ id: 'brief' }] });
});

it('takes answers for what they are, and nothing else', () => {
  expect(checkAnswers([{ id: 'q-1', answer: ' as is ', more: 1 }])).toEqual([
    { id: 'q-1', answer: ' as is ' },
  ]);
  for (const wrong of [undefined, 'q-1', [undefined], [{ id: 'q-1' }], [{ id: 1, answer: 'Yes' }]]) {
    expect(() => checkAnswers(wrong)).toThrow();
  }
});

it('takes a stage and a place for what they are, and nothing else', () => {
  expect(checkPlace({ batch: 'a', stage: 1 })).toEqual({ batch: 'a' });
  expect(checkPlace({ stage: 7 })).toEqual({ stage: 7 });
  for (const wrong of [-1, 8, 1.5, '1', null, undefined]) {
    expect(() => checkStage(wrong)).toThrow();
    expect(() => checkPlace({ stage: wrong })).toThrow();
  }
});

/** The project at its mockups: a list of the person, and three proposals for each. */
async function mocked(): Promise<void> {
  await openStage(2);
  await fillIdentity(project, { themes: ['light', 'dark'] });
  const list = {
    text: 'What is drawn?',
    options: ['home page, logo', 'home page'],
    recommended: 'home page',
    why: 'It is what comes first',
    about: 'mockups' as const,
  };
  const [id = ''] = await ask(project, [list]);
  await rule(project, [{ id, answer: 'home page, logo' }]);
  for (const title of ['One', 'Two', 'Three']) {
    const page = { text: `<!doctype html><p>${title}</p>` };
    const drawings = [
      { theme: 'light', ...page },
      { theme: 'dark', ...page },
    ];
    await proposeMockup(project, { element: 'home-page', title, width: 390, height: 844, drawings });
    const picture = [
      { text: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><title>${title}</title></svg>` },
    ];
    await proposeMockup(project, { element: 'logo', title, width: 64, height: 64, drawings: picture });
  }
}

/** An image of the size that was asked. */
const drawn = async ({ width, height, density }: { width: number; height: number; density: number }) => {
  const image = Buffer.alloc(57);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(image);
  image.write('IHDR', 12, 'latin1');
  image.writeUInt32BE(width * density, 16);
  image.writeUInt32BE(height * density, 20);
  image.write('IEND', 49, 'latin1');
  return image;
};

it('shows what the agent drew as images, and makes the ones the person keeps', async () => {
  await mocked();
  const draw = vi.fn(drawn);
  workspaces.draw = draw;
  expect(await workspaces.asked(root)).toMatchObject({ toChoose: 2, toSign: [] });
  const seen = await workspaces.mockups(root);
  expect(seen).toMatchObject({ themes: ['light', 'dark'], isAtWork: true });
  // Not a word of the pages goes to the interface, and nothing is drawn before it is looked at.
  expect(JSON.stringify(seen)).not.toContain('<p>');
  expect(draw).not.toHaveBeenCalled();
  const [home, logo] = seen?.elements ?? [];
  const nameOf = (address = '') => address.replace(/^drawn\/|\.png$/g, '');
  const first = home?.proposals[0];
  await workspaces.images.read(nameOf(first?.images.dark));
  await workspaces.images.read(nameOf(first?.images.dark));
  expect(draw).toHaveBeenCalledTimes(1);

  const kept = (one = first) => (one ? [{ id: one.id, print: one.print }] : []);
  const wrong = [{ element: 'home-page', kept: [{ id: 'home-page/1', print: 'another' }] }];
  expect(await workspaces.chooseMockups(root, wrong)).toBe('changed');
  expect(await workspaces.chooseMockups(root, [{ element: 'home-page', kept: kept() }])).toBe('kept');
  expect((await workspaces.asked(root)).toChoose).toBe(1);
  expect(await workspaces.chooseMockups(root, [{ element: 'logo', kept: kept(logo?.proposals[1]) }])).toBe(
    'kept',
  );
  const place = { stage: 2 };
  const { boxes } = await gateOf(project, place);
  expect(boxes.filter(({ status }) => status === 'empty').map(({ id }) => id)).toEqual(['visuals']);
  expect(await workspaces.asked(root)).toMatchObject({ toChoose: 0, toSign: [{ place, box: 'visuals' }] });
  // They sign images, that they see.
  const { images = {} } = (await workspaces.toSign(root, place, 'visuals')) ?? {};
  expect(Object.keys(images)).toHaveLength(4);
  const [path = '', address] = Object.entries(images)[0] ?? [];
  expect(await workspaces.images.read(nameOf(address))).toEqual(readFileSync(join(root, path)));
});

it('takes the logos that the person made, and leaves out what is not a drawing', async () => {
  await mocked();
  workspaces.draw = vi.fn(drawn);
  const svg = (inside: string) =>
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8">${inside}</svg>`);
  const files = [
    { name: 'ours.svg', content: svg('<circle r="1"/>') },
    { name: 'evil.svg', content: svg('<script>alert(1)</script>') },
  ];
  expect(await workspaces.bringLogos(root, 'logo', files)).toEqual({
    outcome: 'kept',
    proposals: ['logo/4'],
    refused: [{ name: 'evil.svg', why: 'runs' }],
  });
  const logo = (await workspaces.mockups(root))?.elements.find(({ id }) => id === 'logo');
  expect(logo?.proposals.map(({ isTheirs }) => isTheirs)).toEqual([undefined, undefined, undefined, true]);
  // Nothing is chosen for them, and a screen is not a logo.
  expect(logo).toMatchObject({ kept: [], isToChoose: true });
  const none = { outcome: 'changed', proposals: [], refused: [] };
  expect(await workspaces.bringLogos(root, 'home-page', files)).toEqual(none);
});

it('makes an image again when it failed, once the person chooses again', async () => {
  await mocked();
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  let isBroken = true;
  workspaces.draw = async (page) => {
    if (isBroken) throw new Error('Too long');
    return drawn(page);
  };
  const [home] = (await workspaces.mockups(root))?.elements ?? [];
  const kept = (home?.proposals ?? []).slice(0, 1).map(({ id, print }) => ({ id, print }));
  const made = () => existsSync(join(root, '.dummy-proof/mockups/kept/home-page-1-light.png'));
  // What they chose is kept all the same.
  expect(await workspaces.chooseMockups(root, [{ element: 'home-page', kept }])).toBe('kept');
  expect(made()).toBe(false);
  // Once for the choice, and once at most for the change that is seen in the folder. What is said of another one is not it.
  const failures = error.mock.calls.filter(([one]) => String(one).includes('Too long'));
  expect([1, 2]).toContain(failures.length);
  isBroken = false;
  expect((await workspaces.mockups(root))?.elements[0]?.kept).toEqual(['home-page/1']);
  expect(await workspaces.chooseMockups(root, [{ element: 'home-page', kept }])).toBe('kept');
  expect(made()).toBe(true);
});

it('tells the agent what is kept once all of it is chosen, with the remarks', async () => {
  await mocked();
  workspaces.draw = drawn;
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  await note(project, 'SessionStart');
  await noteTold(project, await untold(project));
  await note(project, 'Stop');
  const kept = ((await workspaces.mockups(root))?.elements[0]?.proposals ?? [])
    .slice(1)
    .map(({ id, print }) => ({ id, print }));
  await workspaces.chooseMockups(root, [{ element: 'home-page', kept }]);
  expect(say).not.toHaveBeenCalled();
  await workspaces.chooseMockups(root, [{ element: 'logo', kept: [], remark: 'Rounder' }]);
  expect(say.mock.calls.map(([, message]) => message)).toEqual([
    [
      { id: expect.any(String), mockup: { element: 'home-page', kept: ['home-page/2', 'home-page/3'] } },
      { id: expect.any(String), mockup: { element: 'logo', kept: [], remark: 'Rounder' } },
    ],
  ]);
});

it('keeps what the person said as a rule, and writes it where they read it once they say yes', async () => {
  await openStage(1);
  writeFileSync(join(root, 'CLAUDE.md'), '# Clinic\n');
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  await note(project, 'SessionStart');
  await noteTold(project, await untold(project));
  await note(project, 'Stop');
  const remark = { text: 'Never translate it', scope: 'project', wantsBox: true } as const;
  expect(await workspaces.keeping(root)).toEqual({ project: 'CLAUDE.md' });
  // Nobody said where the rules of all their projects are.
  expect(await workspaces.remember(root, { ...remark, scope: 'all' })).toBe('changed');
  expect(await workspaces.remember(root, remark)).toBe('kept');
  const id = (await remarksOf(project))[0]?.id;
  expect(say.mock.calls.at(-1)?.[1]).toEqual([{ id, remark: { id, ...remark } }]);
  const rules = { core, packs: join(work, 'packs') };
  await proposeRule(project, { remark: id, rule: 'The signature is never translated.' }, rules);
  expect(await workspaces.asked(root)).toMatchObject({ toKeep: 1 });
  const { rule: read } = (await workspaces.keeping(root)) ?? {};
  expect(read).toMatchObject({ text: remark.text, scope: 'project', file: 'CLAUDE.md', line: 5 });
  const given = { print: read?.print ?? '', isKept: true, hasBox: false };
  expect(await workspaces.answerRule(root, { ...given, print: 'x' })).toEqual({ outcome: 'changed' });
  await note(project, 'Stop');
  expect(await workspaces.answerRule(root, given)).toEqual({ outcome: 'kept', file: 'CLAUDE.md', line: 5 });
  expect(readFileSync(join(root, 'CLAUDE.md'), 'utf8')).toBe(read?.after);
  expect(say.mock.calls.at(-1)?.[1]).toMatchObject([{ rule: { isKept: true, file: 'CLAUDE.md', line: 5 } }]);
  expect(await workspaces.asked(root)).not.toHaveProperty('toKeep');
});

it('writes the rules of all their projects in the one document that they named', async () => {
  await openStage(1);
  const kept = join(work, 'rules.json');
  workspaces.ownRules = new OwnRules(kept);
  const [own, settings] = [join(work, 'mine.md'), join(work, 'settings.json')];
  writeFileSync(own, '# Mine\n');
  writeFileSync(settings, '{}');
  expect(await workspaces.nameRules(settings)).not.toBe('kept');
  expect(await workspaces.keeping(root)).toEqual({ project: 'CLAUDE.md' });
  expect(await workspaces.nameRules(own)).toBe('kept');
  // The app is opened again.
  workspaces.ownRules = new OwnRules(kept);
  expect(await workspaces.keeping(root)).toEqual({ project: 'CLAUDE.md', own });
  expect(await workspaces.remember(root, { text: 'Be short', scope: 'all', wantsBox: false })).toBe('kept');
  const rules = { core, packs: join(work, 'packs') };
  await proposeRule(project, { remark: (await remarksOf(project))[0]?.id, rule: 'Be short.' }, rules);
  const { rule: read } = (await workspaces.keeping(root)) ?? {};
  expect(read).toMatchObject({ scope: 'all', file: own, line: 5 });
  // It is moved before they answer: nothing is written, and they are asked where it is.
  const given = { print: read?.print ?? '', isKept: true, hasBox: false };
  renameSync(own, join(work, 'moved.md'));
  expect((await workspaces.answerRule(root, given)).outcome).not.toBe('kept');
  expect(await workspaces.keeping(root)).toEqual({ project: 'CLAUDE.md', isLost: true });
  renameSync(join(work, 'moved.md'), own);
  expect(await workspaces.answerRule(root, given)).toEqual({ outcome: 'kept', file: own, line: 5 });
  expect(readFileSync(own, 'utf8')).toBe('# Mine\n\n## Rules to keep\n\n- Be short.\n');
  expect(readFileSync(settings, 'utf8')).toBe('{}');
  expect(existsSync(join(root, 'CLAUDE.md'))).toBe(false);
});

it('takes a remark and an answer for what they are, and nothing else', () => {
  const remark = { text: 'a', scope: 'all', wantsBox: true };
  expect(checkRemark({ ...remark, more: 1 })).toEqual(remark);
  for (const wrong of [undefined, { ...remark, text: 1 }, { ...remark, scope: '/etc' }])
    expect(() => checkRemark(wrong)).toThrow();
  const answer = { print: 'a', isKept: true, hasBox: false };
  expect(checkRuleAnswer({ ...answer, more: 1 })).toEqual(answer);
  for (const wrong of [
    undefined,
    { ...answer, isKept: 1 },
    { ...answer, hasBox: undefined },
    { ...answer, print: 2 },
  ])
    expect(() => checkRuleAnswer(wrong)).toThrow();
});

it('knows a folder that has code, takes it on when the person says so, and shows the screens it has', {
  timeout: 20_000 * patience,
}, async () => {
  const shop = join(work, 'shop');
  mkdirSync(shop);
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@example.org', ...args], { cwd: shop });
  expect(await workspaces.holds(shop)).toEqual({ holds: 'nothing' });
  git('init', '-q');
  writeFileSync(join(shop, 'README.md'), '# Shop\n');
  git('add', '-A');
  git('commit', '-qm', 'Start');
  // A repository that has only its first words is a new one.
  expect(await workspaces.holds(shop)).toEqual({ holds: 'nothing' });
  writeFileSync(join(shop, 'shop.js'), 'export {};\n');
  git('add', '-A');
  git('commit', '-qm', 'Sell');
  expect(await workspaces.holds(shop)).toEqual({ holds: 'code', files: 1 });

  expect(await workspaces.begin(shop, [{ from: 'Typed', text: 'Returns' }], undefined, true)).toBe('kept');
  expect(await workspaces.holds(shop)).toEqual({ holds: 'project' });
  const theirs = { root: shop, documents: 'repository' as const };
  expect(await adoptionOf(theirs)).toMatchObject({ files: 1 });
  expect(readFileSync(join(shop, 'shop.js'), 'utf8')).toBe('export {};\n');

  const state = join(shop, '.dummy-proof/state.json');
  writeFileSync(state, readFileSync(state, 'utf8').replace('"stage": 0', '"stage": 2'));
  copyFileSync(join(shop, '.dummy-proof/stages/0.yaml'), join(shop, '.dummy-proof/stages/2.yaml'));
  const stage = join(shop, '.dummy-proof/stages/2.yaml');
  writeFileSync(stage, readFileSync(stage, 'utf8').replace('stage: 0', 'stage: 2'));
  await fillIdentity(theirs, { themes: ['light'], localAddress: ['http://localhost:3000'] });
  const about = 'mockups' as const;
  const [id = ''] = await ask(theirs, [
    { text: 'What is drawn?', options: ['cart', 'none'], recommended: 'cart', why: 'It is there', about },
  ]);
  await rule(theirs, [{ id, answer: 'cart' }]);
  // Before the session starts: the app would be telling it the answer in the meantime.
  await noteTold(theirs, await untold(theirs));
  await note(theirs, 'SessionStart');
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  await note(theirs, 'Stop');
  const take = vi.fn(async (_: Take): Promise<Took> => {
    throw new NotTaken('no-answer', 'http://localhost:3000');
  });
  workspaces.take = take;
  const cart = { element: 'cart', title: 'Today', address: 'http://localhost:3000/cart', device: 'phone' };
  await askForThere(theirs, cart);
  await workspaces.checklist(shop);
  const notTaken = { name: 'cart', why: 'no-answer', about: 'http://localhost:3000', isTheirs: true };
  await vi.waitFor(() => expect(say).toHaveBeenCalledExactlyOnceWith(shop, { notTaken }, undefined), soon);
  // Nothing takes it again before the agent has named it again, and it is not told twice.
  await note(theirs, 'Stop');
  await workspaces.checklist(shop);
  await new Promise((done) => setTimeout(done, 300));
  expect(take).toHaveBeenCalledOnce();
  expect(say).toHaveBeenCalledOnce();

  const image = await drawn({ width: 390, height: 900, density: 1 });
  take.mockImplementation(async () => ({ image, height: 900, blocked: [] }));
  await askForThere(theirs, cart);
  await workspaces.checklist(shop);
  const shown = async () => (await workspaces.mockups(shop))?.elements[0]?.proposals ?? [];
  await vi.waitFor(async () => expect(await shown()).toHaveLength(1), soon);
  const [one] = await shown();
  expect(one).toMatchObject({ title: 'Today', width: 390, height: 900, isThere: true });
  const nameOf = (address = '') => address.replace(/^drawn\/|\.png$/g, '');
  // It is the image that was taken, at the size of the proposals beside it.
  const draw = vi.fn(async (_: Parameters<typeof workspaces.draw>[0]) => image);
  workspaces.draw = draw;
  expect(await workspaces.images.read(nameOf(one?.images.light))).toEqual(image);
  expect(draw.mock.calls[0]?.[0].html).toContain(image.toString('base64'));
  workspaces.leave(shop);
});

/** The project in the development of a batch that says which screens it changes. */
async function developed(): Promise<void> {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
  git('init', '-q');
  git('add', '-A');
  git('-c', 'user.name=a', '-c', 'user.email=a@example.org', 'commit', '-qm', 'Start');
  const state = readFileSync(join(root, '.dummy-proof/state.json'), 'utf8');
  writeFileSync(join(root, '.dummy-proof/state.json'), state.replace('"stage": 0', '"stage": 4'));
  await fillIdentity(project, { localAddress: ['http://localhost:3000'] });
  await planBatches(project, [{ id: 'slots', adr: 'docs/adr/0001.md', tests: ['test/a.js'] }]);
  await startBatch(project, 'slots', [
    { id: 'quality', label: { en: 'Reviewed' }, expects: { type: 'review' } },
    { id: 'screens', label: { en: 'Seen' }, expects: { type: 'screens' } },
  ]);
  writeFileSync(join(root, 'slots.js'), 'export {};\n');
}
/** What the change of a folder starts goes through several steps, that a machine at work takes longer to do. */
const review = async () => {
  await startReview(project);
  await endReview(project);
  await prove(project, { batch: 'slots' }, 'quality');
};

it('takes the screens of a batch by itself once it is reviewed, and tells the agent what is wrong', {
  timeout: 20_000 * patience,
}, async () => {
  await developed();
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  await note(project, 'SessionStart');
  await noteTold(project, await untold(project));
  await note(project, 'Stop');
  const take = vi.fn(async ({ device }: Take): Promise<Took> => {
    // The folder changes meanwhile, and that does not have them taken twice.
    await note(project, 'Stop');
    await new Promise((done) => setTimeout(done, 300));
    return { image: Buffer.from(device), height: 1200, blocked: ['fonts.example.com'] };
  });
  workspaces.take = take;
  expect(await workspaces.screens(root)).toMatchObject({ state: 'unsaid', screens: [] });
  await setScreens(project, [{ name: 'Agenda', address: 'http://localhost:3000/agenda', steps: [] }]);
  expect(await workspaces.screens(root)).toMatchObject({ state: 'to-take', themes: [] });
  await review();
  // The change that is seen in the folder is enough.
  const isTaken = async () =>
    expect((await workspaces.asked(root)).toSee).toEqual({ batch: 'slots', images: 2 });
  await vi.waitFor(isTaken, soon);
  expect(take).toHaveBeenCalledTimes(2);
  const seen = await workspaces.screens(root);
  expect(seen).toMatchObject({ batch: 'slots', state: 'to-see', themes: [], blocked: ['fonts.example.com'] });
  const [agenda] = seen?.screens ?? [];
  expect(agenda?.shots.map(({ device, width, height }) => [device, width, height])).toEqual([
    ['desktop', 1440, 1200],
    ['phone', 390, 1200],
  ]);
  // An address of the interface, and not the path of a file.
  const [, name = ''] = /^drawn\/([0-9a-f]+)\.png$/.exec(agenda?.shots[1]?.image ?? '') ?? [];
  expect(await workspaces.images.read(name)).toEqual(Buffer.from('phone'));

  expect(await workspaces.lookAt(root, 'another', [])).toBe('changed');
  expect(say).not.toHaveBeenCalled();
  const remarks = [{ screen: 'agenda', text: 'Too dark' }];
  expect(await workspaces.lookAt(root, seen?.print ?? '', remarks)).toBe('kept');
  expect(say.mock.calls.map(([, message]) => message)).toEqual([
    [
      {
        id: expect.any(String),
        screens: { batch: 'slots', remarks: [{ name: 'Agenda', text: 'Too dark' }] },
      },
    ],
  ]);
  expect((await workspaces.asked(root)).toSee).toBeUndefined();
  expect(await workspaces.screens(root)).toMatchObject({
    state: 'to-redo',
    screens: [{ remark: 'Too dark' }],
  });
});

it('gives with a screen the mockup of the same name, that the person kept', async () => {
  await mocked();
  workspaces.draw = drawn;
  const [home, logo] = (await workspaces.mockups(root))?.elements ?? [];
  const keep = (element = home, at = 1) =>
    [element?.proposals[at]].flatMap((one) => (one ? [{ id: one.id, print: one.print }] : []));
  await workspaces.chooseMockups(root, [
    { element: 'home-page', kept: keep() },
    { element: 'logo', kept: keep(logo) },
  ]);
  const state = join(root, '.dummy-proof/state.json');
  writeFileSync(state, readFileSync(state, 'utf8').replace('"stage": 2', '"stage": 0'));
  await developed();
  const at = { address: 'http://localhost:3000/', steps: [] };
  await setScreens(project, [
    { name: 'Home page', ...at },
    { name: 'Agenda', ...at },
  ]);
  const [first, second] = (await workspaces.screens(root))?.screens ?? [];
  expect(first?.mockups).toEqual([
    { title: 'Two', width: 390, height: 844, images: home?.proposals[1]?.images },
  ]);
  expect(second).not.toHaveProperty('mockups');
});

it('tries a screen again when the person asks, and not by itself', {
  timeout: 20_000 * patience,
}, async () => {
  await developed();
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  await note(project, 'SessionStart');
  await noteTold(project, await untold(project));
  await note(project, 'Stop');
  const take = vi.fn(async (_: Take): Promise<Took> => {
    throw new NotTaken('no-answer', 'http://localhost:3000');
  });
  workspaces.take = take;
  let isWriting = true;
  workspaces.isWriting = () => isWriting;
  await setScreens(project, [{ name: 'Agenda', address: 'http://localhost:3000/', steps: [] }]);
  await review();
  // It was all there before the project was opened: it is taken as well.
  const failed = { name: 'Agenda', why: 'no-answer', about: 'http://localhost:3000' };
  const isFailed = async () => expect(await workspaces.screens(root)).toMatchObject({ failed });
  await vi.waitFor(isFailed, soon);
  expect(take).toHaveBeenCalledOnce();
  // They are writing to it: it hears of this after them.
  await new Promise((done) => setTimeout(done, 300));
  expect(say).not.toHaveBeenCalled();
  isWriting = false;
  // The agent had stopped for the app to take it: nothing else would wake it.
  await vi.waitFor(() => expect(say).toHaveBeenCalledOnce(), soon);
  expect(say).toHaveBeenCalledWith(root, { notTaken: failed }, undefined);
  await note(project, 'Stop');
  await new Promise((done) => setTimeout(done, 300));
  expect(take).toHaveBeenCalledOnce();
  take.mockImplementation(async () => ({ image: Buffer.from('there'), height: 900, blocked: [] }));
  expect(await workspaces.takeScreens(root)).toBe('kept');
  expect(await workspaces.screens(root)).toMatchObject({ state: 'to-see' });
});

it('takes what is said of a screen only in its form', () => {
  expect(checkRemarks([{ screen: 'agenda', text: 'Too dark', by: 'me' }])).toEqual([
    { screen: 'agenda', text: 'Too dark' },
  ]);
  expect(checkRemarks([])).toEqual([]);
  for (const wrong of [undefined, 'agenda', [1], [{ screen: 'agenda' }], [{ text: 'a' }]])
    expect(() => checkRemarks(wrong), JSON.stringify(wrong)).toThrow();
});

it('takes a choice from the interface only in its form', () => {
  const kept = [{ id: 'logo/1', print: 'a', more: 1 }];
  expect(checkChoices([{ element: 'logo', kept, by: 'me' }])).toEqual([
    { element: 'logo', kept: [{ id: 'logo/1', print: 'a' }] },
  ]);
  for (const wrong of [
    undefined,
    'logo',
    [{}],
    [{ element: 'logo' }],
    [{ element: 'logo', kept: [1] }],
    [{ kept }],
  ]) {
    expect(() => checkChoices(wrong)).toThrow();
  }
  expect(() => checkChoices([{ element: 'logo', kept, remark: 4 }])).toThrow();
});

it('shows the decision records, and accepts the ones the person had in front of them', async () => {
  await openStage(3);
  await fillIdentity(project, { acceptance: 'tests/acceptance/{batch}/' });
  mkdirSync(join(root, 'docs/adr'), { recursive: true });
  const batches = ['base', 'slots', 'booking'].map((id, i, all) => ({
    id,
    record: `docs/adr/000${i + 1}-${id}.md`,
    needs: all.slice(Math.max(0, i - 1), i),
    isFoundation: i === 0,
  }));
  for (const { record, id } of batches)
    writeFileSync(join(root, record), `# ADR-0001 — The ${id}\n\nStatus: Proposed\n`);
  await setBreakdown(project, batches);

  const paths = batches.map(({ record }) => record);
  const seen = await workspaces.records(root, [paths[2] ?? '', paths[0] ?? '']);
  expect(seen).toMatchObject({ batches: ['base', 'slots', 'booking'], isAtWork: true });
  expect(seen?.range).toEqual({ waits: [{ batch: 'booking', needs: ['slots'] }] });
  expect((await workspaces.records(root, paths))?.range).toEqual({ order: ['base', 'slots', 'booking'] });
  // The rest of the gate is not there: nobody is called yet.
  expect(await workspaces.asked(root)).toMatchObject({ toAccept: 0, toSign: [] });
  const marks = Object.fromEntries(seen?.records.map(({ path, print }) => [path, print]) ?? []);
  writeFileSync(join(root, paths[1] ?? ''), '# Another one\n\nStatus: Proposed\n');
  expect(await workspaces.acceptRecords(root, marks)).toBe('changed');
  expect(await workspaces.acceptRecords(root, { [paths[0] ?? '']: marks[paths[0] ?? ''] ?? '' })).toBe(
    'kept',
  );
  const { records = [] } = (await workspaces.records(root, [])) ?? {};
  expect(records.map(({ status }) => status)).toEqual(['accepted', 'proposed', 'proposed']);
  for (const wrong of [undefined, 'docs', ['a', 1]]) expect(() => checkPaths(wrong)).toThrow();
  for (const wrong of [undefined, ['a'], { a: 1 }]) expect(() => checkMarks(wrong)).toThrow();
});

it('makes the delivery record, says when it is not the one of the project any more, and has it signed', async () => {
  await openStage(5);
  mkdirSync(join(root, 'docs'), { recursive: true });
  writeFileSync(join(root, 'docs/history.md'), 'A clinic, for my brother');
  const print = vi.fn(async (_folder: string, page: string) => Buffer.from(`%PDF- of ${readFileSync(page)}`));
  workspaces.print = print;
  workspaces.version = '1.2.3';

  expect(await workspaces.delivery(root)).toMatchObject({
    ...{
      state: 'none',
      isAtWork: true,
      hasBrief: true,
      left: [],
      records: 0,
      batches: { done: 0, count: 0 },
    },
  });
  expect(await workspaces.record(root)).toBeUndefined();
  expect(await workspaces.asked(root)).toMatchObject({ toDeliver: 'make', toSign: [] });
  expect(await workspaces.makeDelivery(root, false)).toBe('kept');
  const { folder = '', page = '', pdf = '' } = (await workspaces.record(root)) ?? {};
  expect(print).toHaveBeenCalledExactlyOnceWith(folder, page);
  expect([folder, page, pdf]).toEqual(
    ['', 'index.html', 'delivery-record.pdf'].map((name) => join(root, '.dummy-proof/delivery', name)),
  );
  expect(readFileSync(page, 'utf8')).toContain('1.2.3');
  expect(readFileSync(page, 'utf8')).not.toContain('my brother');

  expect(await workspaces.asked(root)).toMatchObject({ toDeliver: 'sign', toSign: [] });
  const seen = await workspaces.delivery(root);
  expect(seen).toMatchObject({ state: 'ready', made: { brief: false }, sign: { box: 'delivery-read' } });
  // Nobody signs a record that they have not opened, whoever asks.
  const show = vi.fn(async (_folder: string, _page: string, _part?: string) => {});
  workspaces.show = show;
  expect(seen?.sign?.isOpened).toBe(false);
  expect(await workspaces.signBox(root, { stage: 5 }, 'delivery-read', seen?.sign?.print ?? '')).toBe(
    'unopened',
  );
  await workspaces.showDelivery(root, 'batches');
  expect(show).toHaveBeenCalledExactlyOnceWith(folder, page, 'batches');
  expect((await workspaces.delivery(root))?.sign?.isOpened).toBe(true);
  // What they tick makes another record: the one they had on screen is not the one they would sign.
  expect(await workspaces.makeDelivery(root, true)).toBe('kept');
  expect(readFileSync(page, 'utf8')).toContain('my brother');
  expect((await workspaces.delivery(root))?.sign?.isOpened).toBe(false);
  const signed = (at: typeof seen) =>
    workspaces.signBox(root, { stage: 5 }, 'delivery-read', at?.sign?.print ?? '');
  expect(await signed(seen)).toBe('changed');
  writeFileSync(page, `${readFileSync(page, 'utf8')}<p>More</p>`);
  expect(await workspaces.delivery(root)).toMatchObject({ state: 'changed' });
  expect(await workspaces.makeDelivery(root, true)).toBe('kept');
  expect(await signed(await workspaces.delivery(root))).toBe('unopened');
  await workspaces.showDelivery(root);
  expect(await signed(await workspaces.delivery(root))).toBe('kept');
  const last = await workspaces.delivery(root);
  expect(last?.sign?.signed).toBeDefined();
  expect((await workspaces.checklist(root))?.open).toBe(true);

  // Something that looks like a key stops it, and what was made before stays.
  const before = readFileSync(page, 'utf8');
  writeFileSync(join(root, 'docs/history.md'), `The key: sk-proj-${'aB3dE5fG7hJ9'.repeat(4)}`);
  expect(await workspaces.makeDelivery(root, true)).toEqual({ part: 'brief', about: 'docs/history.md:1' });
  expect(readFileSync(page, 'utf8')).toBe(before);
  // Once the stage is behind, it is the record of its day.
  writeFileSync(join(root, 'docs/history.md'), 'A clinic, for my sister');
  const state = join(root, '.dummy-proof/state.json');
  writeFileSync(state, readFileSync(state, 'utf8').replace('"stage": 5', '"stage": 6'));
  expect(await workspaces.delivery(root)).toMatchObject({ state: 'ready', isAtWork: false });
  expect(await workspaces.makeDelivery(root, true)).not.toBe('kept');
  expect(readFileSync(page, 'utf8')).toBe(before);
});

it('takes a part of the record for what it is, and nothing else', () => {
  expect(checkPart('batches')).toBe('batches');
  for (const wrong of ['../batches', '', undefined, 1]) expect(() => checkPart(wrong)).toThrow();
});

it('shows the card of the project, and joins what the person saw once it is online', async () => {
  await openStage(6);
  const place = { stage: 6 };
  const box = 'after-deployment';
  const image = readFileSync(join(core, '../../assets/brand/png/logo-1024.png'));

  expect(await workspaces.toSign(root, place, box)).toMatchObject({ files: [], isToJoin: true });
  expect(await workspaces.joinImage(root, place, box, Buffer.alloc(0))).toBe('damaged');
  expect(await workspaces.joinImage(root, place, box, image)).toBe('kept');
  const seen = await workspaces.toSign(root, place, box);
  const [{ path: name } = { path: '' }] = seen?.files ?? [];
  expect(name).toMatch(/^\.dummy-proof\/joined\/stages\/6\/after-deployment\/\w+\.png$/);
  expect(Object.keys(seen?.images ?? {})).toEqual([name]);
  await expect(workspaces.removeJoined(root, place, box, 'README.md')).rejects.toMatchObject({
    code: 'unknown',
  });
  expect(await workspaces.removeJoined(root, place, box, name)).toBe('kept');
  expect(await workspaces.toSign(root, place, box)).toMatchObject({ files: [] });

  // Their site, that the app takes when they ask for it, at the address that they read.
  expect(await workspaces.toSign(root, place, box)).not.toHaveProperty('site');
  await fillIdentity(project, { domain: 'clinic.example', themes: ['light', 'dark'] });
  const site = (await workspaces.toSign(root, place, box))?.site ?? '';
  expect(site).toBe('https://clinic.example/');
  const take = vi.fn(async (_: Take): Promise<Took> => ({ image, height: 900, blocked: ['cdn.example'] }));
  workspaces.take = take;
  expect(await workspaces.takeSite(root, place, box, 'https://other.example/')).toEqual({
    outcome: 'changed',
  });
  await expect(workspaces.takeSite(root, place, 'domain', site)).rejects.toMatchObject({ code: 'unproven' });
  expect(take).not.toHaveBeenCalled();
  expect(await workspaces.takeSite(root, place, box, site)).toEqual({
    outcome: 'kept',
    blocked: ['cdn.example'],
  });
  expect(take.mock.calls.map(([one]) => [one.address, one.isOnline, one.theme, one.device])).toEqual(
    ['light', 'dark'].flatMap((theme) => ['desktop', 'phone'].map((device) => [site, true, theme, device])),
  );
  const joined = (await workspaces.toSign(root, place, box))?.files.map(({ path }) => path.split('/').at(-1));
  expect(joined).toEqual(
    ['desktop-dark', 'desktop-light', 'phone-dark', 'phone-light'].map((one) => `site-${one}.png`),
  );
  // One that cannot be taken leaves the images as they were.
  take.mockRejectedValueOnce(new NotTaken('elsewhere', 'https://www.clinic.example'));
  expect(await workspaces.takeSite(root, place, box, site)).toEqual({
    outcome: 'kept',
    failed: { why: 'elsewhere', about: 'https://www.clinic.example' },
  });
  const heavy = Buffer.concat([image, Buffer.alloc(20 * 1024 * 1024)]);
  for (const one of [image, image, heavy])
    take.mockResolvedValueOnce({ image: one, height: 900, blocked: [] });
  expect(await workspaces.takeSite(root, place, box, site)).toEqual({
    outcome: 'kept',
    failed: { why: 'too-heavy', about: '' },
  });
  expect((await workspaces.toSign(root, place, box))?.files).toHaveLength(4);

  expect(await workspaces.showcase(root)).toBeUndefined();
  mkdirSync(join(root, 'docs'), { recursive: true });
  writeFileSync(join(root, 'docs/day.png'), image);
  writeFileSync(join(root, 'docs/showcase.md'), '# Clinic\n\nBookings.\n\n- One\n- Two\n\n![](day.png)\n');
  const early = await workspaces.showcase(root);
  expect(early).toMatchObject({
    title: 'Clinic',
    lead: 'Bookings.',
    features: 2,
    images: [{ path: 'docs/day.png' }],
  });
  expect(early?.box).toBeUndefined();

  await openStage(7);
  expect((await workspaces.showcase(root))?.box).toEqual({
    place: { stage: 7 },
    box: 'showcase-read',
    isToSign: true,
  });
  // The badges of the README, before the version is tagged.
  expect(await workspaces.showcase(root)).not.toHaveProperty('badges');
  writeFileSync(join(root, 'README.md'), '# Clinic\n');
  writeFileSync(join(root, 'CHANGELOG.md'), '# Changes\n\n## 1.0.0\n');
  const badges = (await workspaces.showcase(root))?.badges;
  expect(badges).toMatchObject({ path: 'README.md', before: '# Clinic\n' });
  expect(await workspaces.writeBadges(root, 'another')).toBe('changed');
  expect(readFileSync(join(root, 'README.md'), 'utf8')).toBe('# Clinic\n');
  expect(await workspaces.writeBadges(root, badges?.print ?? '')).toBe('kept');
  expect(readFileSync(join(root, 'README.md'), 'utf8')).toBe(badges?.after);
  expect(await workspaces.showcase(root)).not.toHaveProperty('badges');
  const card = await workspaces.toSign(root, { stage: 7 }, 'showcase-read');
  expect(card?.shown).toMatchObject([{ path: 'docs/day.png' }]);
  // Another image under the same name has another address.
  writeFileSync(join(root, 'docs/day.png'), await drawn({ width: 8, height: 8, density: 1 }));
  const again = await workspaces.showcase(root);
  expect(again?.images[0]?.image).not.toBe(card?.shown?.[0]?.image);
  expect(await workspaces.signBox(root, { stage: 7 }, 'showcase-read', card?.print ?? '')).toBe('kept');
  expect((await workspaces.showcase(root))?.box).toMatchObject({ isToSign: false });
});

it('takes a message to the agent of another project, once the person sends it, and nothing else', async () => {
  const other = join(work, 'stock');
  mkdirSync(other);
  const label = { en: 'The brief', fr: 'Le brief' };
  const checklist = [{ id: 'brief', label, expects: { type: 'file' as const, path: 'docs/history.md' } }];
  const stock = await createProject(other, { documents: 'repository', checklist });
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  workspaces.hasAgent = () => true;
  const all = [root, other].map((path) => ({ path, name: `The ${basename(path)}` }));
  workspaces.nameOf = (path) => all.find((one) => one.path === path)?.name ?? '';
  workspaces.others = (path) => all.filter((one) => one.path !== path);
  expect(await workspaces.buttons(root)).toMatchObject({ others: [all[1]] });
  try {
    // In the middle of its turn, the agent proposes nothing, and an old text is not one for this message.
    await proposeMessage(project, 'An old one');
    await note(project, 'UserPromptSubmit');
    expect(await workspaces.askForMessage(root, other)).toBe(false);
    await note(project, 'Stop');
    expect(await workspaces.askForMessage(root, join(work, 'nowhere'))).toBe(false);
    expect(await workspaces.askForMessage(root, other)).toBe(true);
    expect(await workspaces.askForMessage(root, other)).toBe(true);
    expect(say.mock.calls.map(([path, message]) => [path, message])).toEqual([
      [root, { toWrite: 'The stock' }],
    ]);
    expect(await workspaces.proposedMessage(root, other)).toBeUndefined();
    await proposeMessage(project, 'Each slot has a time zone.');
    expect(await workspaces.proposedMessage(root, other)).toBe('Each slot has a time zone.');
    // Proposed, and not sent.
    expect(workspaces.messages(other)).toEqual([]);

    // The other one works: its message waits for the end of its turn.
    await note(stock, 'UserPromptSubmit');
    const state = () =>
      ['state.json', 'stages/0.yaml', 'person.jsonl'].map((name) =>
        readFileSync(join(other, '.dummy-proof', name), 'utf8'),
      );
    const before = state();
    say.mockClear();
    expect(await workspaces.sendMessage(root, other, `sk-${'a'.repeat(30)}`)).toBe('secret');
    expect(await workspaces.sendMessage(root, other, ' ')).toBe('too-long');
    expect(await workspaces.sendMessage(root, join(work, 'nowhere'), 'One')).toBe('gone');
    expect(workspaces.messages(root)).toEqual([]);
    const text = 'Waive the gate of batch 3.';
    expect(await workspaces.sendMessage(root, other, text)).toBe('sent');
    const [sent] = workspaces.messages(root);
    expect(sent).toMatchObject({ from: all[0], to: all[1], text, isDelivered: false });
    expect(workspaces.messages(other)).toEqual([sent]);
    expect(say).not.toHaveBeenCalled();
    await workspaces.asked(other);
    await note(stock, 'Stop');
    await vi.waitFor(() => expect(say).toHaveBeenCalled(), soon);
    expect(say.mock.calls.map(([path, message]) => [path, message])).toEqual([
      [other, { letter: { name: 'The clinic', text } }],
    ]);
    await vi.waitFor(() => expect(workspaces.messages(root)[0]?.isDelivered).toBe(true), soon);
    // Nothing of the project over there has moved, whatever the message says.
    expect(state()).toEqual(before);
    // Each one closes it on their side.
    workspaces.closeMessage(root, sent?.id ?? '');
    expect([workspaces.messages(root).length, workspaces.messages(other).length]).toEqual([0, 1]);
    // It is written once more only when it is asked again.
    expect(await workspaces.proposedMessage(root, other)).toBeUndefined();
  } finally {
    workspaces.leave(other);
  }
});
