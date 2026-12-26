import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProject, type Project, planBatches, prove, readState, startBatch } from '@dummy-proof/engine';
import { sign, waive } from '@dummy-proof/engine/person';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { checkPlace, checkStage, Workspaces } from '../electron/workspaces.ts';

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
let work: string;
let root: string;
let project: Project;
let changed: ReturnType<typeof vi.fn<(path: string) => void>>;
let workspaces: Workspaces;

beforeEach(async () => {
  work = realpathSync(mkdtempSync(join(tmpdir(), 'workspaces-')));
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
  rmSync(work, { recursive: true, force: true });
});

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

it('signs what the person was shown, and opens the next stage with its own checklist', async () => {
  const closed = await workspaces.checklist(root);
  expect(await workspaces.sign(root, closed?.print ?? '')).toBe(false);
  expect((await readState(project)).stage).toBe(0);
  await proveBrief();
  // What was on screen before the proof is not what they would sign.
  expect(await workspaces.sign(root, closed?.print ?? '')).toBe(false);
  const shown = await workspaces.checklist(root);
  expect(shown?.open).toBe(true);
  expect(await workspaces.sign(root, shown?.print ?? '')).toBe(true);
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

it('takes no signature when the next stage cannot be opened', async () => {
  await proveBrief();
  const sheet = join(root, '.dummy-proof/project.yaml');
  writeFileSync(sheet, 'documents: repository\npacks: [missing]\n');
  const print = (await workspaces.checklist(root))?.print ?? '';
  await expect(workspaces.sign(root, print)).rejects.toMatchObject({ code: 'unknown' });
  expect(readFileSync(join(root, '.dummy-proof/person.jsonl'), 'utf8')).toBe('');
  expect(await readState(project)).toMatchObject({ stage: 0, status: 'gate-ready' });
});

it('goes on from a signature that was given and not followed', async () => {
  await proveBrief();
  const print = (await workspaces.checklist(root))?.print ?? '';
  // The app was closed just after.
  await sign(project, print);
  const shown = await workspaces.checklist(root);
  expect(shown).toMatchObject({ stage: 0, status: 'signed', open: true });
  expect(await workspaces.sign(root, shown?.print ?? '')).toBe(true);
  expect((await readState(project)).stage).toBe(1);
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
  expect(await workspaces.sign(root, early?.print ?? '')).toBe(false);
  expect((await readState(project)).stage).toBe(4);
  await startBatch(project, '0001-dates', [
    { id: 'suite', label: 'Green', expects: { type: 'file', path: 'suite.md' } },
  ]);
  expect(await workspaces.checklist(root)).toMatchObject({
    place: { batch: '0001-dates' },
    stage: 4,
    isAtWork: true,
    batch: { id: '0001-dates', position: 1, count: 2 },
    missing: ['suite'],
    batchesLeft: 0,
  });
  // A stage behind has no batch, and the one of the batches is where the work is.
  expect((await workspaces.checklist(root, 0))?.batch).toBeUndefined();
  expect((await workspaces.checklist(root, 4))?.place).toEqual({ batch: '0001-dates' });
});

it('says that a project has changed, whoever changed it, and not when it is only read', async () => {
  await workspaces.checklist(root);
  await new Promise((done) => setTimeout(done, 300));
  changed.mockClear();
  for (let i = 0; i < 3; i++) await workspaces.checklist(root);
  await new Promise((done) => setTimeout(done, 300));
  expect(changed).not.toHaveBeenCalled();
  await proveBrief();
  await vi.waitFor(() => expect(changed).toHaveBeenCalledWith(root));
  // Several files for one box, and a few words for them.
  await new Promise((done) => setTimeout(done, 300));
  expect(changed.mock.calls.length).toBeLessThanOrEqual(3);
});

it('knows which parts of the plugin have answered since it started the agent', async () => {
  await workspaces.starting(root);
  expect(await workspaces.connections(root)).toEqual({ hooks: false, server: false });
});

it('takes a stage and a place for what they are, and nothing else', () => {
  expect(checkPlace({ batch: 'a', stage: 1 })).toEqual({ batch: 'a' });
  expect(checkPlace({ stage: 7 })).toEqual({ stage: 7 });
  for (const wrong of [-1, 8, 1.5, '1', null, undefined]) {
    expect(() => checkStage(wrong)).toThrow();
    expect(() => checkPlace({ stage: wrong })).toThrow();
  }
});
