// What the app believes, with its key: the agent works under the same account, and can write any file of the project.
import { execFileSync } from 'node:child_process';
import { createHash, generateKeyPairSync, sign as signWith } from 'node:crypto';
import {
  appendFileSync,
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
  type BoxTemplate,
  createProject,
  type Expected,
  gateOf,
  type Keys,
  note,
  type Project,
  prove,
  readState,
  signList,
  strangersOf,
  useKeys,
} from '@dummy-proof/engine';
import { answerStrangers, sign, waive, waiveStray } from '@dummy-proof/engine/person';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Workspaces } from '../electron/workspaces.ts';
import { patience } from './patience.ts';

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
const soon = { timeout: 10_000 * patience, interval: 50 };
const stage = { stage: 0 };
const box = (id: string, expects: Expected): BoxTemplate => ({ id, label: { en: id, fr: id }, expects });

let work: string;
let root: string;
let keys: Keys & Required<Pick<Keys, 'sign'>>;
let project: Project;
let workspaces: Workspaces;
let changed: ReturnType<typeof vi.fn<(path: string) => void>>;

/** Counts its runs out of what it covers, and is green as long as nobody wrote the word that breaks it. */
const program = `
const fs = require('node:fs');
fs.appendFileSync(process.argv[1], 'x');
if (fs.existsSync(process.argv[1] + '-slow'))
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500);
console.log(fs.existsSync(process.argv[1] + '-broken') ? 'red' : 'green');`;
const runs = () => readFileSync(join(work, 'runs'), 'utf8').length;

beforeEach(async () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  keys = {
    key: String(publicKey.export({ format: 'jwk' }).x),
    sign: (text) => signWith(null, Buffer.from(text), privateKey).toString('base64url'),
  };
  useKeys(keys);
  work = realpathSync.native(mkdtempSync(join(tmpdir(), 'strangers-')));
  root = join(work, 'clinic');
  mkdirSync(root);
  execFileSync('git', ['init', '-q'], { cwd: root });
  writeFileSync(join(work, 'runs'), '');
  const command = [process.execPath, '-e', program, join(work, 'runs')];
  project = await createProject(root, {
    documents: 'repository',
    checklist: [
      box('check', { type: 'command', command, prints: 'green' }),
      box('brief', { type: 'file', path: 'docs/history.md', contains: 'clinic' }),
    ],
  });
  mkdirSync(join(root, 'docs'), { recursive: true });
  writeFileSync(join(root, 'docs/history.md'), 'A clinic');
  const agreements = join(work, 'agreements.json');
  const list = { n: 1, projects: { [root]: { commands: [command] } } };
  writeFileSync(agreements, JSON.stringify(signList(list, 'agreements')));
  project = { ...project, agreements };
  changed = vi.fn<(path: string) => void>();
  workspaces = new Workspaces(agreements, { core, packs: join(work, 'packs') }, changed);
});
afterEach(() => {
  workspaces.leave(root);
  useKeys(undefined);
  // Windows keeps a folder as long as a program works in it.
  rmSync(work, { recursive: true, force: true, maxRetries: 20 });
});

/** What the server of the agent does: it has the key to read with, and not the one to sign. */
async function byAgent<T>(act: () => Promise<T>): Promise<T> {
  useKeys({ key: keys.key });
  try {
    return await act();
  } finally {
    useKeys(keys);
  }
}
const proveAll = () =>
  byAgent(async () => {
    for (const id of ['check', 'brief'])
      expect(await prove(project, stage, id)).toMatchObject({ passed: true });
  });

it('runs the proofs of an open gate by itself, once, before the person signs it', async () => {
  await proveAll();
  expect(runs()).toBe(1);
  // Read for the first time, the gate waits for the app.
  const shown = await workspaces.checklist(root);
  expect(shown).toMatchObject({ open: true, beingRead: 'now' });
  // Quicker than the app, they are not on the proof that they are asked to sign.
  expect(await workspaces.sign(root, shown?.print ?? '')).toBe('changed');
  await vi.waitFor(async () => {
    const now = await workspaces.checklist(root);
    expect(now?.open).toBe(true);
    expect(now?.beingRead).toBeUndefined();
  }, soon);
  expect(changed).toHaveBeenCalledWith(root);
  expect(runs()).toBe(2);
  const now = await workspaces.checklist(root);
  expect(now?.boxes[0]?.last?.signature).toBeTruthy();
  // The person signs the one that the app read, and nothing runs once more.
  expect(await workspaces.sign(root, now?.print ?? '')).toBe('signed');
  expect((await readState(project)).stage).toBe(1);
  expect(runs()).toBe(2);
});

it('has nothing to read in a project that is over, the next day', async () => {
  const [state, last] = [join(root, '.dummy-proof/state.json'), { stage: 7 }];
  const checklist = readFileSync(join(root, '.dummy-proof/stages/0.yaml'), 'utf8');
  writeFileSync(join(root, '.dummy-proof/stages/7.yaml'), checklist.replace('stage: 0', 'stage: 7'));
  writeFileSync(state, readFileSync(state, 'utf8').replace('"stage": 0', '"stage": 7'));
  const { print = '' } = (await strangersOf(project)) ?? {};
  await answerStrangers(project, { print, isTaken: true });
  for (const id of ['check', 'brief']) expect(await prove(project, last, id)).toMatchObject({ passed: true });
  await waiveStray(project, 'docs/history.md', 'It was there');
  await sign(project, (await gateOf(project, last)).print);
  expect(await readState(project)).toMatchObject({ stage: 7, status: 'signed' });

  const failed = vi.spyOn(console, 'error').mockReturnValue(undefined);
  for (let turn = 0; turn < 2; turn++) {
    const shown = await workspaces.checklist(root);
    expect(shown).toMatchObject({ open: true, status: 'signed' });
    expect(shown?.beingRead).toBeUndefined();
    await workspaces.where(root);
  }
  expect(failed).not.toHaveBeenCalled();
  failed.mockRestore();
  expect(runs()).toBe(1);
});

it('reads a document once more when the person signs, and runs nothing again', async () => {
  await proveAll();
  await workspaces.checklist(root);
  await vi.waitFor(async () => expect((await workspaces.checklist(root))?.beingRead).toBeUndefined(), soon);
  const { print } = await gateOf(project, stage);
  // It was good when the app read it. Nothing on the way says that it is another one.
  writeFileSync(join(root, 'docs/history.md'), 'Nothing of what is asked');
  expect(await workspaces.checklist(root)).toMatchObject({ open: true, print });
  expect(await workspaces.sign(root, print)).toBe('changed');
  expect(await workspaces.checklist(root)).toMatchObject({ open: false, missing: ['brief'] });
  expect((await readState(project)).stage).toBe(0);
  expect(runs()).toBe(2);
});

it('reads a document once more also when they sign while the rest runs', async () => {
  await proveAll();
  writeFileSync(join(work, 'runs-slow'), '');
  await workspaces.checklist(root);
  await vi.waitFor(() => expect(runs()).toBe(2), soon);
  // The brief was read before the check, that still runs.
  const { print } = await gateOf(project, stage);
  writeFileSync(join(root, 'docs/history.md'), 'Nothing of what is asked');
  expect(await workspaces.sign(root, print)).toBe('changed');
  expect(await workspaces.checklist(root)).toMatchObject({ open: false, missing: ['brief'] });
  expect(runs()).toBe(2);
});

it('reads a proof that another program wrote while it was running the others', async () => {
  const list = join(root, '.dummy-proof/stages/0.yaml');
  await proveAll();
  // Slow enough for that program to have the time.
  writeFileSync(join(work, 'runs-slow'), '');
  await workspaces.checklist(root);
  await vi.waitFor(() => expect(runs()).toBe(2), soon);
  // The app has read the brief, and runs the check: the brief is another one, with a proof that says it is good.
  const said = readFileSync(list, 'utf8');
  const name = /id: brief[\s\S]*?proof: (\S+)/.exec(said)?.[1] ?? '';
  const other = 'Nothing of what is asked';
  const proof = readFileSync(join(root, `.dummy-proof/proofs/${name}.yaml`), 'utf8');
  const mark = createHash('sha256').update(other).digest('hex');
  const forged = proof.replace(/report: .*/, `report: ${mark}`);
  expect(forged).not.toBe(proof);
  writeFileSync(join(root, 'docs/history.md'), other);
  writeFileSync(join(root, '.dummy-proof/proofs/brief-forged.yaml'), forged);
  writeFileSync(list, said.replace(`proof: ${name}`, 'proof: brief-forged'));
  const { atRead } = workspaces as unknown as { atRead: Map<string, { done: Promise<void> }> };
  await atRead.get(root)?.done;
  const now = await workspaces.checklist(root);
  expect(now).toMatchObject({ open: false, missing: expect.arrayContaining(['brief']) });
  expect(await workspaces.sign(root, now?.print ?? '')).toBe('changed');
});

it('has the agent go on with a box that does not hold, and waits for the end of its turn to look', async () => {
  const say = vi.fn(() => true);
  Object.assign(workspaces, { say, hasAgent: () => true });
  await note(project, 'start');
  await note(project, 'SessionStart', { source: 'startup' });
  await note(project, 'UserPromptSubmit');
  await workspaces.checklist(root);
  await proveAll();
  expect(await workspaces.checklist(root)).toMatchObject({ open: true, beingRead: 'later' });
  // Green when the agent ran it, and not any more: nothing of what it covers has changed.
  writeFileSync(join(work, 'runs-broken'), '');
  await new Promise((done) => setTimeout(done, 500));
  expect(runs()).toBe(1);
  await note(project, 'Stop', { running: 0 });
  await vi.waitFor(() => expect(say).toHaveBeenCalledWith(root, { goOn: ['check'] }, undefined), soon);
  expect(await workspaces.checklist(root)).toMatchObject({ open: false, missing: ['check'] });
  expect(runs()).toBe(2);
});

it('has a signature wait for the gate to be read, and take it when nothing had to run', async () => {
  await waive(project, stage, 'check', 'It is a sample');
  await byAgent(() => prove(project, stage, 'brief'));
  const { print } = await gateOf(project, stage);
  expect(await workspaces.sign(root, print)).toBe('signed');
  expect((await readState(project)).stage).toBe(1);
});

it('has nobody wait for the agent when there is nothing to run', async () => {
  Object.assign(workspaces, { say: () => true, hasAgent: () => true });
  await note(project, 'start');
  await note(project, 'SessionStart', { source: 'startup' });
  await note(project, 'UserPromptSubmit');
  await waive(project, stage, 'check', 'It is a sample');
  await byAgent(() => prove(project, stage, 'brief'));
  await vi.waitFor(async () => {
    const now = await workspaces.checklist(root);
    expect(now?.open).toBe(true);
    expect(now?.beingRead).toBeUndefined();
  }, soon);
  expect(runs()).toBe(0);
});

it('shows what was not done from here, and has it count once the person takes it on', async () => {
  await proveAll();
  await waive(project, stage, 'check', 'It is a sample');
  expect(await workspaces.strangers(root)).toBeUndefined();
  expect((await workspaces.asked(root)).isToAgree).toBeUndefined();
  const line = { at: new Date().toISOString(), by: 'the person', act: 'waive', place: stage, box: 'brief' };
  appendFileSync(join(root, '.dummy-proof/person.jsonl'), `${JSON.stringify({ ...line, reason: 'So' })}\n`);
  const found = await workspaces.strangers(root);
  expect(found).toMatchObject({ lines: [{ act: 'waive', about: 'brief', words: 'So' }], keyIs: 'kept' });
  expect((await workspaces.asked(root)).isToAgree).toBe(true);
  expect(await workspaces.answerStrangers(root, 'another', true)).toBe('changed');
  expect(await workspaces.answerStrangers(root, found?.print ?? '', true)).toBe('kept');
  expect(await workspaces.strangers(root)).toBeUndefined();
  workspaces.keyIs = 'not-kept';
  appendFileSync(join(root, '.dummy-proof/person.jsonl'), `${JSON.stringify({ ...line, reason: 'No' })}\n`);
  expect(await workspaces.strangers(root)).toMatchObject({ keyIs: 'not-kept' });
});

it('stops what it runs when the project is closed, and says nothing of it', async () => {
  await proveAll();
  await workspaces.checklist(root);
  const { atRead } = workspaces as unknown as { atRead: Map<string, { done: Promise<void> }> };
  await vi.waitFor(() => expect(atRead.size).toBe(1), soon);
  const { done } = atRead.get(root) ?? {};
  workspaces.leave(root);
  await done;
  expect((await readState(project)).status).toBe('gate-ready');
});
