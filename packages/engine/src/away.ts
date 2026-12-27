// The person says that they step away: what they are asked waits for them, and the agent goes on with what does not need it.
import { breakdownOf, isLeft } from './breakdown.ts';
import { notCommitted, stash } from './commits.ts';
import { EngineError } from './errors.ts';
import { read, readLines, write } from './files.ts';
import { gateOf, log } from './gate.ts';
import type { Project } from './project.ts';
import { type Pending, pendingOf } from './questions.ts';
import { atWork } from './stages.ts';
import { placeAtWork, readState, type State, writeState } from './state.ts';
import { knownAmong } from './strays.ts';

/** On this computer: whoever takes the project elsewhere is there. */
const file = '.dummy-proof/proofs/raw/away.json';

/** Since when they are away, or nothing. */
export async function awaySince({ root }: Pick<Project, 'root'>): Promise<string | undefined> {
  try {
    const { since } = Object(JSON.parse((await read(root, file)) ?? ''));
    return typeof since === 'string' ? since : undefined;
  } catch {
    return undefined;
  }
}

export async function stepAway({ root }: Project): Promise<void> {
  await write(root, file, JSON.stringify({ since: new Date().toISOString() }));
}

/** What went on without them. */
export interface Meanwhile {
  since: string;
  /** The batches that were done, in their order. */
  done: string[];
  /** The boxes that were proven, and not again. */
  proven: number;
  /** What waits for an answer. */
  asked: number;
}

export async function meanwhileOf(project: Project): Promise<Meanwhile | undefined> {
  const since = await awaySince(project);
  if (!since) return undefined;
  const lines = (await readLines(project.root, '.dummy-proof/journal.jsonl')).filter(
    ({ at }) => String(at) > since,
  );
  const of = (event: string) => lines.filter((line) => line.event === event);
  const done = of('batch').flatMap(({ batch, status }) => (status === 'done' ? [String(batch)] : []));
  const proven = new Set(of('ticked').map(({ place, box }) => JSON.stringify([place, box])));
  const asked = (await pendingOf(project)).filter((one) => 'id' in one).length;
  return { since, done, proven: proven.size, asked };
}

/** They are back: says what went on without them. */
export async function comeBack(project: Project): Promise<Meanwhile | undefined> {
  const meanwhile = await meanwhileOf(project);
  await write(project.root, file, '{}');
  return meanwhile;
}

const isQuestion = (one: Pending): one is Extract<Pending, { question: unknown }> => 'question' in one;

/**
 * The first batch of the range that can start while they are away, or nothing. A question holds the batch that it was asked
 * in, and the ones that need it. Asked between two batches, or about a change of decision, it holds them all.
 */
export async function nextWithout(project: Project, state: State): Promise<string | undefined> {
  const pending = (await pendingOf(project)).filter((one) => 'id' in one || 'change' in one);
  const batches = await breakdownOf(project);
  const held = new Set<string>();
  for (const one of pending) {
    if (!isQuestion(one) || !one.during) return undefined;
    held.add(one.during);
  }
  for (let size = -1; size !== held.size; ) {
    size = held.size;
    for (const { id, needs = [] } of batches) if (needs.some((need) => held.has(need))) held.add(id);
  }
  const isReady = (id: string) =>
    (batches.find((one) => one.id === id)?.needs ?? []).every((need) =>
      state.batches.some((one) => one.id === need && !isLeft(one.status)),
    );
  return state.next?.find((id) => !held.has(id) && isReady(id));
}

/** The batch at work, when it waits for an answer of a person who is away, and the one that can take its place. */
export async function asideOf(
  project: Project,
  state: State,
): Promise<{ batch: string; next?: string } | undefined> {
  const batch = atWork(state)?.id;
  if (state.stage !== 4 || !batch || !(await awaySince(project))) return undefined;
  const isHeld = (await pendingOf(project)).some((one) => isQuestion(one) && one.during === batch);
  if (!isHeld) return undefined;
  const next = await nextWithout(project, state);
  return { batch, ...(next ? { next } : {}) };
}

/**
 * Puts aside the batch at work, that waits for an answer: what it has changed goes in the stash of git, and it comes back
 * before the others once it is answered. Gives the batch that takes its place.
 */
export async function putAside(project: Project): Promise<{ aside: string; next: string; state: State }> {
  const { root } = project;
  const state = await readState(project);
  if (!(await awaySince(project)))
    throw new EngineError('too-soon', 'The person is there: a batch waits for their answer');
  const held = await asideOf(project, state);
  if (!held)
    throw new EngineError('too-soon', 'No question holds the batch at work: ask it first, with "ask"');
  const { batch, next } = held;
  if (!next)
    throw new EngineError(
      'too-soon',
      'No other batch of the range can go on without the answer: do what is left of this one, and stop',
    );
  const { strays } = await gateOf(project, placeAtWork(state));
  if (strays.length > 0)
    throw new EngineError('too-soon', `The stage does not allow these: ${strays.slice(0, 5).join(', ')}`);
  // A rule that they kept, or a report that they sent, is not of the batch: the next one works with it.
  const { tests = [] } = (await breakdownOf(project)).find(({ id }) => id === batch) ?? {};
  const known = await knownAmong(project, (await notCommitted(root)) ?? []);
  const stays = known.filter((path) => !tests.includes(path));
  const work = await stash(root, `dummy-proof: ${batch}`, stays);
  if (work === undefined)
    throw new EngineError('git', 'Git did not put the batch aside: see "git status" and "git stash list"');
  const rest = (state.next ?? []).filter((id) => id !== next);
  const put: State = {
    ...state,
    batches: state.batches.map((one) => (one.id === batch ? { ...one, status: 'todo' as const } : one)),
    // The first one, once it can go on.
    next: [batch, ...rest],
    aside: { ...state.aside, [batch]: work },
  };
  await writeState(root, put);
  await log(project, 'aside', { batch });
  return { aside: batch, next, state: put };
}
