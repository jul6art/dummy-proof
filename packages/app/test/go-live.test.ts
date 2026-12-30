// The go-live, that the person passes with one press: from its button, or with their answer to the agent.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  advance,
  ask,
  type BoxTemplate,
  createProject,
  gateOf,
  identityOf,
  note,
  type Project,
  prove,
  type Question,
  readPack,
  readState,
  useKeys,
} from '@dummy-proof/engine';
import { fillIdentity, setPace, sign, startPace } from '@dummy-proof/engine/person';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { countOf, isTheirs } from '../electron/away.ts';
import { type Say, Workspaces } from '../electron/workspaces.ts';
import { installation } from './installation.ts';
import { patience } from './patience.ts';

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
const { stages } = await readPack(core);
const soon = { timeout: 15_000 * patience, interval: 50 };
const one: BoxTemplate = { id: 'one', label: 'One', expects: { type: 'file', path: 'ready.md' } };
const online: Question = {
  text: 'Do we put it online together now?',
  options: ['yes', 'no'],
  recommended: 'yes',
  why: 'It is a site',
  field: 'goesOnline',
};

let work: string;
let root: string;
let project: Project;
let workspaces: Workspaces;
let say: ReturnType<typeof vi.fn<Say>>;

/** To the go-live, with the boxes of the pack that comes with the app. */
async function to(stage: number): Promise<void> {
  for (let now = (await readState(project)).stage; now < stage; now++) {
    await prove(project, { stage: now }, 'one');
    await sign(project, (await gateOf(project, { stage: now })).print);
    const isOff = (await identityOf(project)).values.goesOnline === 'no' ? 'no' : 'yes';
    const its = (stages[6] ?? []).filter(({ when }) => [when?.goesOnline ?? isOff].flat().includes(isOff));
    await advance(project, now + 1 === 6 ? its : [one]);
  }
}

beforeEach(async () => {
  work = realpathSync.native(mkdtempSync(join(tmpdir(), 'go-live-')));
  root = join(work, 'clinic');
  mkdirSync(root);
  writeFileSync(join(root, 'ready.md'), 'Ready\n');
  useKeys(installation());
  project = await createProject(root, { documents: 'repository', checklist: [one] });
  workspaces = new Workspaces(join(work, 'agreements.json'), { core, packs: join(work, 'packs') }, () => {});
  say = vi.fn<Say>(() => true);
  workspaces.say = say;
});
afterEach(() => {
  workspaces.leave(root);
  useKeys(undefined);
  rmSync(work, { recursive: true, force: true, maxRetries: 20 });
});

const stage = async () => (await readState(project)).stage;

it.each([true, false])('is passed with one press, in a project that waits for them: %s', async (waits) => {
  await startPace(project);
  await setPace(project, waits);
  await to(6);
  expect((await workspaces.checklist(root))?.missing).toContain('server');
  expect(await workspaces.skipOnline(root)).toBe('kept');
  expect(await stage()).toBe(7);
  expect((await identityOf(project)).values.goesOnline).toBe('no');
  // It is their word: nobody asks them to sign this stage later.
  expect((await workspaces.asked(root)).unsigned ?? []).not.toContain(6);
  // Pressed twice, it passes one stage.
  expect(await workspaces.skipOnline(root)).toBe('kept');
  expect(await stage()).toBe(7);
});

it('is passed by their answer to the agent, that leads the next stage then', async () => {
  await startPace(project);
  await to(6);
  workspaces.hasAgent = () => true;
  await note(project, 'SessionStart', { source: 'startup' });
  await note(project, 'UserPromptSubmit');
  const [id = ''] = await ask(project, [online]);
  await note(project, 'Stop');
  // It goes on without them everywhere else, and waits here.
  await workspaces.checklist(root);
  await new Promise((done) => setTimeout(done, 400));
  expect(await stage()).toBe(6);
  const asked = await workspaces.asked(root);
  expect(asked).toMatchObject({ goesAlone: true, waiting: [{ id, isLeftToThem: true }] });
  expect(isTheirs(asked)).toBe(true);
  expect(countOf(asked)).toBe(1);
  expect(await workspaces.countFor(root)).toBe(1);
  expect(await workspaces.rule(root, [{ id, answer: 'no' }])).toBe('kept');
  expect(await stage()).toBe(7);
  await vi.waitFor(() => expect(say).toHaveBeenCalled(), soon);
  expect(countOf(await workspaces.asked(root))).toBe(0);
});

it('counts what waits for them in the terminal too, as long as the project is open', async () => {
  await startPace(project);
  // Nobody has opened it since the app started: nothing is waited for there.
  expect(await workspaces.countFor(root)).toBe(0);
  await workspaces.checklist(root);
  await note(project, 'SessionStart', { source: 'startup' });
  await note(project, 'UserPromptSubmit');
  await note(project, 'PermissionRequest');
  expect(await workspaces.countFor(root)).toBe(0);
  workspaces.hasAgent = () => true;
  expect(await workspaces.countFor(root)).toBe(1);
  await note(project, 'PostToolBatch');
  expect(await workspaces.countFor(root)).toBe(0);
  workspaces.isHeldBack = () => true;
  expect(await workspaces.countFor(root)).toBe(1);
  workspaces.leave(root);
  expect(await workspaces.countFor(root)).toBe(0);
});

it('goes on with the boxes when they say yes', async () => {
  await to(6);
  const [id = ''] = await ask(project, [online]);
  expect(await workspaces.rule(root, [{ id, answer: 'yes' }])).toBe('kept');
  expect(await stage()).toBe(6);
  expect((await workspaces.checklist(root))?.missing).toContain('server');
});

it('is passed from the sheet of the project too', async () => {
  await to(6);
  expect(await workspaces.fill(root, 'goesOnline', 'no')).toBe('kept');
  expect(await stage()).toBe(7);
});

it('has nothing to sign but the stage, for a project that never went online', async () => {
  await startPace(project);
  await setPace(project, true);
  await fillIdentity(project, { goesOnline: 'no' });
  await to(6);
  await workspaces.checklist(root);
  await vi.waitFor(
    async () => expect(await workspaces.asked(root)).toMatchObject({ toSign: [], stageToSign: { stage: 6 } }),
    soon,
  );
  expect(countOf(await workspaces.asked(root))).toBe(1);
  // An answer about something else is no signature.
  const other = {
    ...online,
    options: ['One', 'Two'],
    recommended: 'One',
    field: undefined,
  } as unknown as Question;
  const [id = ''] = await ask(project, [other]);
  expect(await workspaces.rule(root, [{ id, answer: 'Two' }])).toBe('kept');
  expect(await stage()).toBe(6);
});

it('is held by a file that the stage does not allow, as any other one', async () => {
  execFileSync('git', ['init', '-q'], { cwd: root });
  await to(6);
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src/page.js'), 'let slots;\n');
  expect(await workspaces.skipOnline(root)).toBe('kept');
  expect(await stage()).toBe(6);
  expect(await workspaces.checklist(root)).toMatchObject({
    missing: [],
    strays: ['src/page.js'],
    open: false,
  });
});

it('is refused at another stage, and changes nothing', async () => {
  await to(5);
  expect(await workspaces.skipOnline(root)).toBe('not-at-work');
  expect(await stage()).toBe(5);
  expect((await identityOf(project)).values.goesOnline).toBeUndefined();
});
