import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { parse } from 'yaml';
import {
  type Box,
  boxOf,
  type Checklist,
  type Place,
  placeName,
  readChecklist,
  samePlace,
  writeBox,
} from './checklist.ts';
import { EngineError } from './errors.ts';
import { type Evidence, isStale } from './evidence.ts';
import type { Expected } from './expected.ts';
import { alone, append, read, readLines } from './files.ts';
import type { Project } from './project.ts';
import { checkName, readState, type State, writeState } from './state.ts';

/** What the engine read for one box, one day. */
export interface Proof extends Evidence {
  place: Place;
  box: string;
  /** What the box expected. Another expectation needs another proof. */
  expected: Expected;
  at: string;
  passed: boolean;
}

/** A box as it is, not as its file says. */
export interface BoxSeen extends Box {
  /** The last proof taken: the one that ticks the box, or the one that says why it is empty. */
  last?: Proof;
  /** It was ticked, and the files it covers have changed since. */
  stale?: true;
}

export interface Gate {
  /** Never "almost": every box is ticked or waived. */
  open: boolean;
  /** The boxes that are not. */
  missing: string[];
  boxes: BoxSeen[];
  /** The mark of all that is above, proofs included: the person signs this, and nothing that is written later. */
  print: string;
}

export const personFile = '.dummy-proof/person.jsonl';

export async function log({ root }: Project, event: string, about: object = {}): Promise<void> {
  await append(root, '.dummy-proof/journal.jsonl', { at: new Date().toISOString(), event, ...about });
}

/** Writes in the journal what happened in a session, for the app. The names of things only, never what was said. */
export async function note(project: Project, event: string, about: object = {}): Promise<void> {
  await readState(project);
  await log(project, `session/${event}`, about);
}

/** Where the last run of a box is kept, out of git: what it printed, and why it did not tick the box. */
export function lastRunOf(place: Place, box: string): { output: string; attempt: string } {
  const folder = 'batch' in place ? `batches/${checkName(place.batch)}` : `stages/${place.stage}`;
  const path = `.dummy-proof/proofs/raw/${folder}/${checkName(box)}`;
  return { output: `${path}.txt`, attempt: `${path}.yaml` };
}

/** A proof taken for this box, as it is now. Written by hand, for another one, or before this checklist: nothing. */
export async function proofIn(
  root: string,
  path: string,
  place: Place,
  { id, expects }: Box,
  since: string,
): Promise<Proof | undefined> {
  try {
    const proof = Object(parse((await read(root, path)) ?? '')) as Proof;
    const isIts =
      proof.box === id && samePlace(place, proof.place) && isDeepStrictEqual(proof.expected, expects);
    return isIts && Date.parse(proof.at) >= Date.parse(since) ? proof : undefined;
  } catch {
    return undefined;
  }
}

/** The proof that ticks a box, if there is one. */
export async function proofOf(
  root: string,
  place: Place,
  box: Box,
  since: string,
): Promise<Proof | undefined> {
  if (box.status !== 'ticked' || !box.proof) return undefined;
  const path = `.dummy-proof/proofs/${checkName(box.proof, 100)}.yaml`;
  const proof = await proofIn(root, path, place, box, since);
  return proof?.passed === true ? proof : undefined;
}

/** What the person did for one box, since it is there. */
export async function wordsOf(
  root: string,
  place: Place,
  { since }: Checklist,
): Promise<Record<string, unknown>[]> {
  return (await readLines(root, personFile)).filter(
    ({ at, place: its }) => samePlace(place, its) && Date.parse(String(at)) >= Date.parse(since),
  );
}

export function isAtWork({ stage, status, batches }: State, place: Place): boolean {
  // Signed, a stage can still change until the next one: it only needs another signature. The last one is the end.
  if (!('batch' in place)) return place.stage === stage && !(stage === 7 && status === 'signed');
  const batch = batches.find(({ id }) => id === place.batch);
  return batch?.status === 'in-progress' || batch?.status === 'gate-ready';
}

/** Reads the boxes, and believes none of them: a ticked box has its proof, a waived one the word of the person. */
export async function gateOf(project: Project, place: Place): Promise<Gate> {
  const { root } = project;
  const checklist = await readChecklist(project, place);
  // What is behind is shown as it was: the project has moved on since.
  const atWork = isAtWork(await readState(project), place);
  const waived = new Set(
    (await wordsOf(root, place, checklist)).filter(({ act }) => act === 'waive').map(({ box }) => box),
  );
  const boxes: BoxSeen[] = [];
  // One after the other: they read the same files, and the second one finds them read.
  for (const { proof: name, ...box } of checklist.boxes) {
    if (box.status === 'waived' && waived.has(box.id)) {
      boxes.push(box);
      continue;
    }
    const proof = await proofOf(root, place, { ...box, ...(name ? { proof: name } : {}) }, checklist.since);
    if (proof && name && !(atWork && (await isStale(root, box.expects, proof)))) {
      boxes.push({ ...box, proof: name, last: proof });
      continue;
    }
    const last =
      proof ?? (await proofIn(root, lastRunOf(place, box.id).attempt, place, box, checklist.since));
    boxes.push({ ...box, status: 'empty', ...(last ? { last } : {}), ...(proof ? { stale: true } : {}) });
  }
  const missing = boxes.filter(({ status }) => status === 'empty').map(({ id }) => id);
  const print = createHash('sha256').update(JSON.stringify(boxes)).digest('hex');
  return { open: missing.length === 0, missing, boxes, print };
}

/** Refuses a gate that is closed, and names what is missing. */
export async function openGate(project: Project, place: Place): Promise<Gate> {
  const gate = await gateOf(project, place);
  if (!gate.open) {
    throw new EngineError('closed', `The gate of ${placeName(place)} is closed: ${gate.missing.join(', ')}`);
  }
  return gate;
}

/** Writes in the state whether the gate is ready. The boxes decide, this only says it. */
async function follow(project: Project, place: Place, moved: boolean): Promise<void> {
  const [{ open }, state] = [await gateOf(project, place), await readState(project)];
  if ('batch' in place) {
    const batch = state.batches.find(({ id }) => id === place.batch);
    if (batch) batch.status = open ? 'gate-ready' : 'in-progress';
  } else {
    state.status = open ? 'gate-ready' : 'open';
  }
  // A box that moved: the agent is not stuck any more. A proof that fails moves nothing.
  if (moved) delete state.blocked;
  await writeState(project.root, state);
}

/** What a change of box writes in it, and what the journal says of it. */
export interface Change extends Pick<Box, 'status' | 'proof'> {
  event: string;
  reason?: string;
}

/** The box of a gate at work, and its checklist. The ones behind and ahead are not touched. */
export async function boxAtWork(
  project: Project,
  place: Place,
  id: string,
): Promise<{ box: Box; checklist: Checklist }> {
  checkName(id);
  const state = await readState(project);
  const checklist = await readChecklist(project, place);
  const box = boxOf(checklist, place, id);
  if (!isAtWork(state, place)) {
    throw new EngineError('not-at-work', `The gate of ${placeName(place)} is not the one at work`);
  }
  return { box, checklist };
}

/** Changes one box, alone at work on the project. */
export async function changeBox(
  project: Project,
  place: Place,
  id: string,
  prepare: (box: Box, checklist: Checklist) => Promise<Change>,
): Promise<void> {
  await alone(project.root, async () => {
    const { box, checklist } = await boxAtWork(project, place, id);
    // Out of date, a ticked box is empty too.
    const wasEmpty = box.status === 'empty' || (await gateOf(project, place)).missing.includes(id);
    const { event, reason, ...change } = await prepare(box, checklist);
    await writeBox(project, place, checklist, id, change);
    // To prove a full box again is no progress: an agent could go round that way for ever.
    const isSame = change.status === 'ticked' && !wasEmpty;
    await follow(project, place, change.status !== 'empty' && !isSame);
    const { proof } = change;
    await log(project, isSame ? 'ticked-again' : event, {
      place,
      box: id,
      ...(proof ? { proof } : {}),
      ...(reason ? { reason } : {}),
    });
  });
}
