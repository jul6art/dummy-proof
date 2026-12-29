// What the person starts, stops and undoes in the development. The batches of a range follow each other by themselves.

import { isDeepStrictEqual } from 'node:util';
import { parse } from 'yaml';
import { isProvenHere } from './again.ts';
import { changedIn } from './amendments.ts';
import { awaySince, nextWithout, putAside } from './away.ts';
import { breakdownOf, isLeft, rangeOf, recordsFolder } from './breakdown.ts';
import { type BoxTemplate, fileOf } from './checklist.ts';
import { marked, notCommitted, others, restore } from './commits.ts';
import { EngineError } from './errors.ts';
import { alone, read } from './files.ts';
import { gateOf, log } from './gate.ts';
import { git } from './git.ts';
import { acceptancePlace, identityOf } from './identity.ts';
import { isFree } from './pace.ts';
import type { Project } from './project.ts';
import { pendingOf, untold } from './questions.ts';
import { specs } from './sections.ts';
import { personFile, say } from './signed.ts';
import { atWork, finish, start } from './stages.ts';
import { readState, type State, writeState } from './state.ts';
import { takeReference } from './strays.ts';

function checkDevelopment({ stage }: State): void {
  if (stage !== 4) throw new EngineError('not-at-work', 'The batches are made at the stage 4');
}

/**
 * Starts the batches that the person picked, one after the other, in their order. Refused when one of them needs a batch
 * that is neither done nor picked. While the agent is in the middle of a turn, the first one waits for the end of it: what
 * the agent writes until then is not of this batch.
 */
export async function runBatches(
  project: Project,
  picked: string[],
  checklist: BoxTemplate[],
  isBusy = false,
): Promise<string[]> {
  return alone(project.root, async () => {
    // The person starts them: nothing holds the ones after these any more.
    const { paused: _, ...state } = await readState(project);
    checkDevelopment(state);
    const range = rangeOf(await breakdownOf(project), picked);
    if ('waits' in range) {
      const why = range.waits.map(({ batch, needs }) => `${batch} needs ${needs.join(', ')}`);
      throw new EngineError('too-soon', `These batches are not done: ${why.join('; ')}`);
    }
    const [first, ...next] = range.order;
    if (!first) throw new EngineError('unknown', 'No batch to start');
    // The batches of another range do not come after these ones.
    if (isBusy && !atWork(state)) await writeState(project.root, { ...state, next: range.order });
    else await start(project, { ...state, next }, first, checklist);
    await log(project, 'run', { batches: range.order });
    return range.order;
  });
}

/** Has the range end with the batch at work. In a project that goes on alone, it stays there until the person starts one. */
export async function stopAfter(project: Project): Promise<void> {
  await alone(project.root, async () => {
    const { next = [], ...state } = await readState(project);
    const isPaused = await isFree(project.root);
    if (next.length === 0 && (!isPaused || state.paused)) return;
    await writeState(project.root, { ...state, ...(isPaused ? { paused: true } : {}) });
    await log(project, 'run', { batches: [] });
  });
}

/** The batches that a project that goes on alone has to start now, in their order. */
export async function toRun(project: Project): Promise<string[]> {
  const state = await readState(project);
  if (state.stage !== 4 || state.paused || atWork(state) || state.next?.length) return [];
  if (!(await isFree(project.root))) return [];
  const left = (await breakdownOf(project)).filter(({ status }) => isLeft(status)).map(({ id }) => id);
  const range = rangeOf(await breakdownOf(project), left);
  return 'waits' in range ? [] : range.order;
}

/** What became of the range: the batch that was over, and the one that has started. */
export interface Went {
  finished?: string;
  started?: string;
}

/**
 * Goes on with the range: ends the batch at work once its gate is open, and starts the next one. No signature is asked
 * between the two: the person signs the stages. A question that waits for them holds the range, until the agent has the
 * answer. While they are away, it only holds the batches that need the answer.
 */
export async function goOn(project: Project, checklist: () => Promise<BoxTemplate[]>): Promise<Went> {
  return alone(project.root, async () => {
    const went: Went = {};
    let state = await readState(project);
    const batch = atWork(state);
    // A small one is made after the development too.
    if (state.stage !== 4 && !batch) return went;
    if (batch) {
      const place = { batch: batch.id };
      if (!(await gateOf(project, place)).open || !(await isProvenHere(project, place))) return went;
      state = await finish(project, state, batch.id);
      went.finished = batch.id;
    }
    if (!state.next?.length) return went;
    // Answered, and the agent does not know it yet: the batch would start without the answer.
    if ((await untold(project)).length > 0) return went;
    // A change of decision that waits for them can be about the next batch.
    const isHeld = async () => (await pendingOf(project)).some((one) => 'id' in one || 'change' in one);
    let id = state.next[0];
    if (await awaySince(project)) id = await nextWithout(project, state);
    else if (await isHeld()) return went;
    if (!id) return went;
    const next = state.next.filter((one) => one !== id);
    await start(project, { ...state, next }, id, await checklist());
    return { ...went, started: id };
  });
}

/** While the person is away, another batch of the range takes the place of the one that waits for their answer. */
export async function setAside(
  project: Project,
  checklist: () => Promise<BoxTemplate[]>,
): Promise<{ aside: string; started: string }> {
  return alone(project.root, async () => {
    const boxes = await checklist();
    const { aside, next, state } = await putAside(project);
    await start(project, state, next, boxes);
    return { aside, started: next };
  });
}

/** Whether something is left to do for `goOn`, before the gate is read. */
export const isToGoOn = (state: State): boolean =>
  atWork(state) ? atWork(state)?.status === 'gate-ready' : state.stage === 4 && (state.next ?? []).length > 0;

/**
 * The batches that a return to each one would undo: the ones that were done after it, and the one at work. A batch that is
 * not there has no commit to return to, or nothing came after it.
 */
export async function returnsOf(project: Project): Promise<Record<string, string[]>> {
  const state = await readState(project);
  if (state.stage !== 4) return {};
  const working = atWork(state)?.id;
  const isDone = (id: string) => state.batches.some((one) => one.id === id && one.status === 'done');
  const after: string[] = working ? [working] : [];
  const returns: Record<string, string[]> = {};
  for (const { batch } of await marked(project.root)) {
    if (!isDone(batch)) continue;
    if (after.length > 0)
      returns[batch] = state.batches.map(({ id }) => id).filter((id) => after.includes(id));
    after.push(batch);
  }
  return returns;
}

/**
 * What a return does not undo: a decision that the person changed since. The records and the specs stay as they are, and so
 * do the acceptance tests of the batches that it opened again or added.
 */
async function decidedSince({ root }: Project, batch: string): Promise<string[]> {
  const { finished } = Object(parse((await read(root, fileOf({ batch }))) ?? '')) as { finished?: unknown };
  const changes = (await changedIn(root)).filter(({ at }) => at > String(finished ?? ''));
  if (changes.length === 0) return [];
  const { acceptance } = (await identityOf({ root })).values;
  const ids = new Set(changes.flatMap(({ reopened, added }) => [...reopened, ...added]));
  return [recordsFolder, specs, ...[...ids].map((id) => acceptancePlace(String(acceptance), id))];
}

/**
 * Returns to a batch that is done: the files of the project are as they were in its commit, in a new commit, and nothing
 * goes from the history. What the engine keeps, and what the person has said, stays as it is now. `seen`: the batches they
 * were told that this undoes.
 */
export async function returnTo(project: Project, batch: string, seen: string[]): Promise<void> {
  const { root } = project;
  await alone(root, async () => {
    const state = await readState(project);
    checkDevelopment(state);
    const undone = (await returnsOf(project))[batch];
    if (!undone || !isDeepStrictEqual(undone, seen))
      throw new EngineError('changed', `What a return to ${batch} undoes has changed since it was read`);
    const left = await notCommitted(root);
    // It would be lost: it is in no commit.
    if (!left || left.length > 0)
      throw new EngineError('not-committed', `Not in any commit: ${(left ?? []).slice(0, 5).join(', ')}`);
    const commit = (await marked(root)).find((one) => one.batch === batch)?.commit;
    if (!commit || !(await restore(root, commit, await decidedSince(project, batch))))
      throw new EngineError('git', 'Git did not put the files back');
    const isSame = (await git(root, 'diff', '--cached', '--quiet', ...others)) !== undefined;
    if (
      !isSame &&
      (await git(root, 'commit', '-q', '-m', `Return to batch ${batch}`, ...others)) === undefined
    ) {
      await restore(root, 'HEAD');
      throw new EngineError('git', 'Git made no commit');
    }
    const { blocked: _, next: __, ...rest } = state;
    const batches = state.batches.map((one) =>
      undone.includes(one.id) ? { ...one, status: 'todo' as const } : one,
    );
    await say(root, personFile, {
      at: new Date().toISOString(),
      by: 'the person',
      act: 'return',
      batch,
      undone,
    });
    // They went back to look at something: what comes next is for them to say.
    const isPaused = await isFree(root);
    await writeState(root, { ...rest, batch, batches, ...(isPaused ? { paused: true } : {}) });
    await takeReference(project);
    await log(project, 'returned', { batch, undone });
  });
}
