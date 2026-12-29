// The stages that go on without a signature. The app closes them once all is proven, and says that nobody signed: the person
// can do it later, one by one, and nothing that was made since waits for it.
import { isProvenHere } from './again.ts';
import { isLeft } from './breakdown.ts';
import { type BoxTemplate, samePlace } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone } from './files.ts';
import { gateOf, log, openGate } from './gate.ts';
import { isFree } from './pace.ts';
import type { Project } from './project.ts';
import { canSign, isWatched, personFile, saidIn, say, sayOfApp } from './signed.ts';
import { isAsIs, isDaily } from './small.ts';
import { advance, atWork, planOf } from './stages.ts';
import { readState, type State, writeState } from './state.ts';

/**
 * The stage whose gate is open in a project that waits for the person: only their signature is left, and no box says it. The
 * mark is the one that they sign.
 */
export async function stageToSign(project: Project): Promise<{ stage: number; print: string } | undefined> {
  const state = await readState(project);
  const { stage, status, batches } = state;
  if ((stage === 7 && status === 'signed') || atWork(state) || (await isFree(project.root))) return undefined;
  if (stage === 4 && batches.some((one) => isLeft(one.status))) return undefined;
  // Taken as it is, it goes on from one small batch to the next: they deliver it when they want.
  if (await isDaily(project, state)) return undefined;
  const { open, print } = await gateOf(project, { stage });
  return open ? { stage, print } : undefined;
}

/** Whether the stage at work has all its proofs, and only misses the word of the person. */
export async function isToPass(project: Project): Promise<boolean> {
  const state = await readState(project);
  const { stage, status, batches } = state;
  const isOver = stage === 7 && status === 'signed';
  if (isOver || atWork(state) || !(await isFree(project.root))) return false;
  if (stage === 4 && batches.some(({ status }) => isLeft(status))) return false;
  if (await isDaily(project, state)) return false;
  const place = { stage };
  return (await gateOf(project, place)).open && (await isProvenHere(project, place));
}

/** Closes the gate of the stage at work, that nobody signed, and says so. */
async function close(project: Project, state: State, print: string): Promise<void> {
  const { root } = project;
  const { stage } = state;
  if (!(await isFree(root)) || (isWatched() && !canSign()))
    throw new EngineError('unsigned', `The person has not signed the gate of the stage ${stage}`);
  if (!(await isProvenHere(project, { stage })))
    throw new EngineError('unproven', `The app has not run the proofs of the stage ${stage} by itself`);
  await sayOfApp(root, 'close', { place: { stage }, gate: print, ...planOf(state) });
  await log(project, 'passed', { place: { stage } });
}

/**
 * Goes to the next stage, that nobody signed, or ends the project at the last one. Refused when the project waits for the
 * person, or when a proof is missing.
 */
export async function passStage(project: Project, checklist: BoxTemplate[] = []): Promise<void> {
  if ((await readState(project)).stage < 7)
    return advance(project, checklist, (state, print) => close(project, state, print));
  await alone(project.root, async () => {
    const state = await readState(project);
    const { print } = await openGate(project, { stage: state.stage });
    await close(project, state, print);
    await writeState(project.root, { ...state, status: 'signed' });
  });
}

/** How a stage that is behind was closed, and the mark of its gate as it was. */
export interface Closed {
  stage: number;
  at?: string;
  isSigned: boolean;
  /** Nobody led it: the person took the project as it was, from the stage after these. */
  isAsIs?: true;
}

/** The stages behind, in their order: signed by the person, or passed without them. */
export async function closedIn(project: Pick<Project, 'root'>): Promise<Closed[]> {
  const { stage, status } = await readState(project as Project);
  const lines = await saidIn(project.root);
  const asIs = await isAsIs(project.root);
  const count = stage + (stage === 7 && status === 'signed' ? 1 : 0);
  return Array.from({ length: count }, (_, i): Closed => {
    const place = { stage: i };
    const isOpening = (line: Record<string, unknown>) => line.act === 'open' && samePlace(place, line.place);
    // Opened again by a change of decision, what was signed before says nothing of it.
    const since = lines.slice(lines.findLastIndex(isOpening) + 1);
    const its = since.filter(
      ({ act, place: where, gate }) =>
        (act === 'sign' || act === 'close') && typeof gate === 'string' && samePlace(place, where),
    );
    const signed = its.findLast(({ act }) => act === 'sign');
    const last = signed ?? its.at(-1);
    if (asIs && i < 4 && !last) return { stage: i, isSigned: false, isAsIs: true };
    return { stage: i, isSigned: signed !== undefined, ...(last ? { at: String(last.at) } : {}) };
  });
}

/** Signs a stage that went on without the person: `seen` is the mark of its gate, as they had it in front of them. */
export async function signLate(project: Project, stage: number, seen: string): Promise<void> {
  const { root } = project;
  await alone(root, async () => {
    const behind = (await closedIn(project)).find((one) => one.stage === stage);
    if (!behind) throw new EngineError('not-at-work', `The stage ${stage} is not behind`);
    if (behind.isSigned) return;
    if (behind.isAsIs)
      throw new EngineError('not-at-work', `Nobody led the stage ${stage}: there is nothing to sign`);
    const place = { stage };
    const { print } = await gateOf(project, place);
    if (print !== seen)
      throw new EngineError('changed', `The gate of the stage ${stage} has changed since it was read`);
    await say(root, personFile, {
      at: new Date().toISOString(),
      by: 'the person',
      act: 'sign',
      place,
      gate: print,
      isLate: true,
    });
    await log(project, 'signed', { place });
  });
}
