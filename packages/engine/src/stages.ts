import { type Document, isMap, parseDocument, stringify } from 'yaml';
import { breakdownOf } from './breakdown.ts';
import { keepStart } from './changes.ts';
import { type BoxTemplate, fileOf, format, instantiate, samePlace, writeChecklist } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone, inside, read, readLines, write } from './files.ts';
import { log, openGate } from './gate.ts';
import type { Project } from './project.ts';
import { checkName, readState, type State, writeState } from './state.ts';
import { takeReference } from './strays.ts';
import { personFile } from './words.ts';
import { workInSheet } from './work.ts';

/**
 * Goes to the next stage, with its checklist. Every box is ticked or waived, and the person signed the gate as it
 * is now. The last stage has no next one: its signature ends the project.
 */
export async function advance(project: Project, checklist: BoxTemplate[]): Promise<void> {
  const boxes = instantiate(checklist, 'the next stage');
  await alone(project.root, async () => {
    const state = await readState(project);
    if (state.stage === 7) throw new EngineError('too-soon', 'Nothing comes after the last stage');
    const place = { stage: state.stage };
    const { print } = await openGate(project, place);
    const signed = (await readLines(project.root, personFile)).some(
      (line) => line.act === 'sign' && samePlace(place, line.place) && line.gate === print,
    );
    if (!signed)
      throw new EngineError('unsigned', `The person has not signed the gate of the stage ${state.stage}`);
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

/** Keeps the names of the acceptance tests of a batch, as they are the first time. They came with what the person signed. */
async function acceptTests(project: Project, id: string): Promise<void> {
  const batch = (await breakdownOf(project)).find((one) => one.id === id);
  if (!batch || batch.accepted || batch.tests.length === 0) return;
  const plan = await readPlan(project.root, id);
  plan.set('accepted', plan.createNode(batch.tests));
  await write(project.root, fileOf({ batch: id }), plan.toString(format));
}

const batchOf = (state: State, id: string) => {
  const batch = state.batches.find((one) => one.id === checkName(id));
  if (!batch) throw new EngineError('unknown', `No batch ${id}`);
  return batch;
};

/** The batch at work, if there is one. */
const atWork = ({ batches }: State) =>
  batches.find(({ status }) => status === 'in-progress' || status === 'gate-ready');

/** Something moved: the agent is not stuck where it was. */
const moved = ({ blocked: _, ...state }: State): State => state;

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
  const boxes = instantiate(checklist, `the batch ${checkName(id)}`);
  await alone(project.root, async () => {
    const state = await readState(project);
    const batch = batchOf(state, id);
    const other = atWork(state);
    if (other) throw new EngineError('too-soon', `The batch ${other.id} is not finished`);
    if (state.stage < 4) throw new EngineError('too-soon', 'The breakdown is not signed yet');
    if (batch.status === 'done')
      throw new EngineError('too-soon', `The batch ${id} is done: reopen it first`);
    await acceptTests(project, id);
    const plan = await readPlan(project.root, id);
    plan.set('since', new Date().toISOString());
    plan.delete('finished');
    plan.set('work', await workInSheet(project));
    plan.set('boxes', plan.createNode(boxes));
    await write(project.root, fileOf({ batch: id }), plan.toString(format));
    await keepStart(project, id, boxes);
    batch.status = 'in-progress';
    state.batch = id;
    await writeState(project.root, moved(state));
    await log(project, 'batch', { batch: id, status: batch.status });
  });
}

/** Ends the batch at work, once its gate is open. */
export async function finishBatch(project: Project): Promise<void> {
  await alone(project.root, async () => {
    const state = await readState(project);
    const batch = atWork(state);
    if (!batch) throw new EngineError('too-soon', 'No batch is at work');
    await openGate(project, { batch: batch.id });
    const plan = await readPlan(project.root, batch.id);
    plan.set('finished', new Date().toISOString());
    await write(project.root, fileOf({ batch: batch.id }), plan.toString(format));
    batch.status = 'done';
    await writeState(project.root, moved(state));
    await log(project, 'batch', { batch: batch.id, status: batch.status });
  });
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
