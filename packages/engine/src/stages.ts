import { type Document, isMap, parseDocument, stringify } from 'yaml';
import { adoptionOf } from './adoption.ts';
import { breakdownOf, isLeft } from './breakdown.ts';
import { changedNames, keepStart } from './changes.ts';
import {
  adoptedBoxes,
  type BoxTemplate,
  fileOf,
  format,
  instantiate,
  samePlace,
  writeChecklist,
} from './checklist.ts';
import { headOf, mark, unstash } from './commits.ts';
import { EngineError } from './errors.ts';
import { alone, inside, read, write } from './files.ts';
import { log, openGate } from './gate.ts';
import type { Project } from './project.ts';
import { seal } from './seals.ts';
import { saidIn, sayOfApp } from './signed.ts';
import { checkName, readState, type State, writeState } from './state.ts';
import { sealReference, takeFiles, takeReference } from './strays.ts';
import { workInSheet } from './work.ts';

/** What a stage behind has said of the batches: no one goes out of the breakdown without the person. */
export const planOf = ({ stage, batches }: State): { plan?: string[] } =>
  stage === 3 ? { plan: batches.map(({ id }) => id) } : {};

/**
 * Goes to the next stage, with its checklist. Every box is ticked or waived, and the person signed the gate as it
 * is now. The last stage has no next one: its signature ends the project. `pass`: what closes a gate that they have not
 * signed, in a project that does not wait for them. It never says that they did.
 */
export async function advance(
  project: Project,
  checklist: BoxTemplate[],
  pass?: (state: State, print: string) => Promise<void>,
): Promise<void> {
  const boxes = instantiate(checklist, 'the next stage');
  await alone(project.root, async () => {
    const state = await readState(project);
    if (state.stage === 7) throw new EngineError('too-soon', 'Nothing comes after the last stage');
    const place = { stage: state.stage };
    const { print } = await openGate(project, place);
    const signed = (await saidIn(project.root)).some(
      (line) => line.act === 'sign' && samePlace(place, line.place) && line.gate === print,
    );
    if (!signed) {
      if (!pass)
        throw new EngineError('unsigned', `The person has not signed the gate of the stage ${state.stage}`);
      await pass(state, print);
    }
    state.stage += 1;
    state.status = 'open';
    await writeChecklist(project.root, { stage: state.stage }, boxes);
    if (state.stage === 4) for (const { id } of state.batches) await acceptTests(project, id);
    await writeState(project.root, moved(state));
    await takeReference(project);
    await log(project, 'stage', { stage: state.stage, status: state.status });
  });
}

export interface BatchPlan {
  id: string;
  /** Its decision record, a path of the project. */
  adr: string;
  /** Its acceptance tests, written before any code. */
  tests: string[];
}

async function readPlan(root: string, id: string): Promise<Document> {
  const path = fileOf({ batch: id });
  const plan = parseDocument((await read(root, path)) ?? '');
  if (plan.errors.length > 0 || !isMap(plan.contents))
    throw new EngineError('damaged', `Not a batch: ${path}`);
  return plan;
}

/**
 * Keeps the names of the acceptance tests of a batch, as they are the first time. They came with what the person signed, or
 * they are kept once they are seen red: the ones of a batch that a change of decision adds or opens again.
 */
export async function acceptTests(project: Project, id: string): Promise<void> {
  const batch = (await breakdownOf(project)).find((one) => one.id === id);
  if (!batch || batch.accepted || batch.tests.length === 0) return;
  const plan = await readPlan(project.root, id);
  plan.set('accepted', plan.createNode(batch.tests));
  await write(project.root, fileOf({ batch: id }), plan.toString(format));
  // The stage does not allow them to change any more: they are known as they are now.
  await takeFiles(project, batch.tests);
}

const batchOf = (state: State, id: string) => {
  const batch = state.batches.find((one) => one.id === checkName(id));
  if (!batch) throw new EngineError('unknown', `No batch ${id}`);
  return batch;
};

/** The batch at work, if there is one. */
export const atWork = ({ batches }: State): State['batches'][number] | undefined =>
  batches.find(({ status }) => status === 'in-progress' || status === 'gate-ready');

/** Something moved: the agent is not stuck where it was. `aside`: what is still put aside. */
const moved = ({ blocked: _, aside: before, ...state }: State, aside = before): State =>
  aside && Object.keys(aside).length > 0 ? { ...state, aside } : state;

/** Adds batches after the ones already planned. */
export async function planBatches(project: Project, plans: BatchPlan[]): Promise<void> {
  if (!Array.isArray(plans)) throw new EngineError('damaged', 'Not a list of batches');
  for (const plan of plans) {
    const { id, adr, tests } = Object(plan) as BatchPlan;
    checkName(id);
    await inside(project.root, adr);
    const isTest = (test: unknown) => typeof test === 'string' && test.trim() !== '';
    if (!Array.isArray(tests) || tests.length === 0 || !tests.every(isTest)) {
      throw new EngineError('damaged', `The batch ${id} has no acceptance test`);
    }
  }
  await alone(project.root, async () => {
    const state = await readState(project);
    const ids = [...state.batches, ...plans].map(({ id }) => id);
    const twice = ids.find((id, i) => ids.indexOf(id) < i);
    if (twice) throw new EngineError('exists', `There is a batch ${twice} already`);
    for (const { id, adr, tests } of plans) {
      state.batches.push({ id, status: 'todo' });
      await write(project.root, fileOf({ batch: id }), stringify({ batch: id, adr, tests }, format));
    }
    await writeState(project.root, moved(state));
    await log(project, 'planned', { batches: plans.map(({ id }) => id) });
  });
}

/** Starts a batch, or starts again one that was reopened: its whole checklist is empty. One batch at a time. */
export async function startBatch(project: Project, id: string, checklist: BoxTemplate[]): Promise<void> {
  await alone(project.root, async () => start(project, await readState(project), id, checklist));
}

/** The same, for who is alone at work on the project already. The state it is given is the one that is written. */
export async function start(
  project: Project,
  { next = [], ...state }: State,
  id: string,
  checklist: BoxTemplate[],
): Promise<void> {
  checkName(id);
  const batch = batchOf(state, id);
  const { needs = [], isFoundation } = (await breakdownOf(project)).find((one) => one.id === id) ?? {};
  const isCatchingUp = isFoundation === true && (await adoptionOf(project)) !== undefined;
  const boxes = instantiate(isCatchingUp ? adoptedBoxes(checklist) : checklist, `the batch ${id}`);
  const other = atWork(state);
  if (other) throw new EngineError('too-soon', `The batch ${other.id} is not finished`);
  if (state.stage < 4) throw new EngineError('too-soon', 'The breakdown is not signed yet');
  if (batch.status === 'done') throw new EngineError('too-soon', `The batch ${id} is done: reopen it first`);
  if (batch.status === 'dropped') throw new EngineError('too-soon', `The batch ${id} was dropped`);
  const left = needs.filter((one) => state.batches.some(({ id, status }) => id === one && isLeft(status)));
  if (left.length > 0)
    throw new EngineError('too-soon', `The batch ${id} needs ${left.join(', ')}, that is not done`);
  const plan = await readPlan(project.root, id);
  // Opened again while it was at work, it goes on from the same start: what it had changed is not committed.
  const isUnderWay = batch.status === 'reopened' && plan.has('from') && !plan.has('finished');
  // It was put aside, and goes on from what was committed since: what is proven of it stays, as long as it holds.
  const { [id]: work, ...others } = state.aside ?? {};
  const isBack = work !== undefined && batch.status === 'todo' && plan.has('boxes');
  if (!isBack) plan.set('since', new Date().toISOString());
  plan.delete('finished');
  const from = isUnderWay ? plan.get('from') : await headOf(project.root);
  if (from) plan.set('from', from);
  else plan.delete('from');
  plan.set('work', await workInSheet(project));
  if (!isBack) plan.set('boxes', plan.createNode(boxes));
  await write(project.root, fileOf({ batch: id }), plan.toString(format));
  await seal(project.root, { batch: id });
  if (!isUnderWay) await keepStart(project, id, boxes);
  const batches = state.batches.map((one) =>
    one.id === id ? { ...one, status: 'in-progress' as const } : one,
  );
  // Said as long as it is at work, when it did not go back by itself.
  const isWhole = work === undefined || (isBack && (await unstash(project.root, work)));
  const aside = isWhole ? others : { ...others, [id]: String(work) };
  await writeState(
    project.root,
    moved({ ...state, batches, batch: id, ...(next.length > 0 ? { next } : {}) }, aside),
  );
  await log(project, 'batch', { batch: id, status: 'in-progress' });
}

/** Ends the batch at work, once its gate is open. */
export async function finishBatch(project: Project): Promise<void> {
  await alone(project.root, async () => {
    const state = await readState(project);
    const batch = atWork(state);
    if (!batch) throw new EngineError('too-soon', 'No batch is at work');
    await finish(project, state, batch.id);
  });
}

/** The same, for who is alone at work on the project already. Its commit is marked: the person can return to it. */
export async function finish(project: Project, state: State, id: string): Promise<State> {
  const { root } = project;
  const { boxes, print, small } = await openGate(project, { batch: id });
  // The person can have let them go without a red one: they stay as they are all the same.
  await acceptTests(project, id);
  const plan = await readPlan(root, id);
  plan.set('finished', new Date().toISOString());
  plan.delete('reopened');
  if (small?.grown) plan.set('grown', plan.createNode(small.grown));
  await write(root, fileOf({ batch: id }), plan.toString(format));
  // Its tests are known from here on, whoever saw them red: nothing is kept for a batch that is over.
  await sealReference(root);
  // After the development, the stage allows none of what it changed: these are known as they are now.
  if (state.stage !== 4) await takeFiles(project, (await changedNames(root, id)) ?? []);
  await sayOfApp(root, 'close', {
    place: { batch: id },
    gate: print,
    ...(small?.grown ? { grown: small.grown } : {}),
  });
  if (boxes.some(({ expects, status }) => expects.type === 'commit' && status === 'ticked'))
    await mark(root, id);
  const batches = state.batches.map((one) => (one.id === id ? { ...one, status: 'done' as const } : one));
  const { [id]: _, ...aside } = state.aside ?? {};
  const next = moved({ ...state, batches }, aside);
  await writeState(root, next);
  await log(project, 'batch', { batch: id, status: 'done' });
  return next;
}

/** Opens a finished batch again: a decision changed, or something was missed. It goes through its gate again. */
export async function reopenBatch(project: Project, id: string): Promise<void> {
  checkName(id);
  await alone(project.root, async () => {
    const state = await readState(project);
    const batch = batchOf(state, id);
    if (batch.status !== 'done') throw new EngineError('too-soon', `The batch ${id} is not finished`);
    batch.status = 'reopened';
    await writeState(project.root, moved(state));
    await log(project, 'batch', { batch: id, status: batch.status });
  });
}
