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
import { EngineError, unlessOutside } from './errors.ts';
import { type Evidence, isEvidence, isStale } from './evidence.ts';
import type { Expected } from './expected.ts';
import { alone, append, read, readLines } from './files.ts';
import { isFree } from './pace.ts';
import type { Project } from './project.ts';
import { isMoved, linesOfMoved, type Moved, movedIn } from './seals.ts';
import { inOneReading, once } from './shared.ts';
import { ofAppIn } from './signed.ts';
import { isAskedOf, type SmallSeen, smallNow } from './small.ts';
import { checkName, placeAtWork, readState, type State, writeState } from './state.ts';
import { hasReference, straysOf, takeReference } from './strays.ts';
import { filesAt } from './tree.ts';
import { wordsOf } from './words.ts';

/** What the engine read for one box, one day. */
export interface Proof extends Evidence {
  place: Place;
  box: string;
  /** What the box expected. Another expectation needs another proof. */
  expected: Expected;
  at: string;
  passed: boolean;
  /** The app took it by itself, and signed it. */
  signature?: string;
}

/** A box as it is, not as its file says. */
export interface BoxSeen extends Box {
  /** The last proof taken: the one that ticks the box, or the one that says why it is empty. */
  last?: Proof;
  /** It was ticked, and the files it covers have changed since. */
  stale?: true;
  /** It waits for the signature of the person, and the project does not: the gate can open without it. */
  unsigned?: true;
  /** It is for the person to answer, to choose or to accept, and nobody waits for them: the app goes on by itself. */
  goesOn?: true;
  /** Who let it go, when and why. */
  waiver?: { at: string; by: string; reason: string };
}

export interface Gate {
  /** Never "almost": every box is ticked or waived, or only unsigned, and nothing else has changed. */
  open: boolean;
  /** The boxes that are not. */
  missing: string[];
  /** The files that changed and that the stage does not allow. One of them closes the gate. */
  strays: string[];
  /** What the state says, and that was not done from the app. It closes the gate until the person takes it on. */
  moved?: Moved;
  /** A small batch: what it is, and whether it has grown. */
  small?: SmallSeen;
  boxes: BoxSeen[];
  /** The mark of all that is above, proofs included: the person signs this, and nothing that is written later. */
  print: string;
}

/** Whether a box keeps its gate closed. */
export const isLacking = ({ status, unsigned }: Pick<BoxSeen, 'status' | 'unsigned'>): boolean =>
  status === 'empty' && !unsigned;

/**
 * Whether what a signature is about is there to read. Without its files, there is nothing to sign yet: they are for the agent
 * to write. The person joins their images.
 */
export async function isToSignIn(root: string, expects: Expected): Promise<boolean> {
  if (expects.type !== 'signature') return false;
  if (expects.joined) return true;
  const files = await Promise.all(
    (expects.of ?? []).map((path) => filesAt(root, [path]).catch(unlessOutside)),
  );
  return files.every((some) => some && (expects.optional || some.length > 0));
}

/** A box that is empty, in one line for the agent: what it asks for, and why it is not ticked. */
export function lineOf({ id, label, last, stale }: BoxSeen): string {
  const why = stale ? 'its files have changed since its proof' : last?.reason;
  const text = typeof label === 'string' ? label : (label.en ?? Object.values(label)[0]);
  return `- ${id}: ${text}${why ? ` (${why})` : ''}`;
}

export async function log({ root }: Project, event: string, about: object = {}): Promise<void> {
  await append(root, '.dummy-proof/journal.jsonl', { at: new Date().toISOString(), event, ...about });
}

/** Writes in the journal what happened in a session, for the app. The names of things only, never what was said. */
export async function note(project: Project, event: string, about: object = {}): Promise<void> {
  await readState(project);
  await log(project, `session/${event}`, about);
}

/**
 * Looks at what the last tools have changed, and writes in the journal what the stage does not allow. The new ones come
 * back: the agent is told once.
 */
export async function noteStrays(project: Project): Promise<string[]> {
  return alone(project.root, async () => {
    if (!(await hasReference(project.root))) {
      await takeReference(project);
      return [];
    }
    // Not the whole gate: this comes after every tool.
    const strays = [...(await straysOf(project, true)).keys()];
    const events = await readLines(project.root, '.dummy-proof/journal.jsonl');
    const last = events.findLast(
      ({ event }) => event === 'strays' || event === 'undone' || event === 'stage',
    );
    const before: unknown[] = last?.event === 'strays' && Array.isArray(last.files) ? last.files : [];
    const added = strays.filter((name) => !before.includes(name));
    if (added.length > 0) await log(project, 'strays', { files: strays });
    else if (strays.length === 0 && before.length > 0) await log(project, 'undone', { files: before });
    else return added;
    // To undo is no progress, or an agent could do and undo for ever. It is one when nothing else was in the way.
    const place = placeAtWork(await readState(project));
    await follow(project, place, (await gateOf(project, place)).open);
    return added;
  });
}

/** Where the last run of a box is kept, out of git: what it printed, and why it did not tick the box. */
export function lastRunOf(place: Place, box: string): { output: string; attempt: string } {
  const folder = 'batch' in place ? `batches/${checkName(place.batch)}` : `stages/${place.stage}`;
  const path = `.dummy-proof/proofs/raw/${folder}/${checkName(box)}`;
  return { output: `${path}.txt`, attempt: `${path}.yaml` };
}

/** A proof taken for this box, as it is now. Of another form, for another box, or before this checklist: nothing. */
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
    return isIts &&
      typeof proof.at === 'string' &&
      isEvidence(proof) &&
      Date.parse(proof.at) >= Date.parse(since)
      ? proof
      : undefined;
  } catch {
    return undefined;
  }
}

/** What a proof says, whoever took it. */
export function unsigned(proof: Proof): Proof {
  const {
    signature: _,
    project: __,
    key: ___,
    ...said
  } = proof as Proof & { project?: unknown; key?: unknown };
  return said;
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

export function isAtWork({ stage, status, batches }: State, place: Place): boolean {
  // Signed, a stage can still change until the next one: it only needs another signature. The last one is the end.
  if (!('batch' in place)) return place.stage === stage && !(stage === 7 && status === 'signed');
  const batch = batches.find(({ id }) => id === place.batch);
  return batch?.status === 'in-progress' || batch?.status === 'gate-ready';
}

/** Reads one box, and does not believe it: a ticked one has its proof, a waived one the word of the person. */
async function readBox(
  root: string,
  place: Place,
  { proof: name, ...box }: Box,
  {
    since,
    atWork,
    waivers,
    isOurs,
    isAlone,
  }: {
    since: string;
    atWork: boolean;
    waivers: Record<string, unknown>[];
    isOurs: (thing: object) => boolean;
    isAlone: boolean;
  },
): Promise<BoxSeen> {
  const waiver = box.status === 'waived' && waivers.findLast((one) => one.box === box.id);
  if (waiver) {
    const [at, by, reason] = [waiver.at, waiver.by, waiver.reason].map(String) as [string, string, string];
    return { ...box, waiver: { at, by, reason } };
  }
  const found = await proofOf(root, place, { ...box, ...(name ? { proof: name } : {}) }, since);
  // A program can write that the app took it: it says so when it is true.
  const proof = found && (found.signature === undefined || isOurs(found) ? found : unsigned(found));
  if (proof && name && !(atWork && (await isStale(root, box.expects, proof))))
    return { ...box, proof: name, last: proof };
  const last = proof ?? (await proofIn(root, lastRunOf(place, box.id).attempt, place, box, since));
  // What the person does themselves, out of this computer, is done or it is not. To read is not to do.
  const isUnsigned = isAlone && !box.isDeed && (await isToSignIn(root, box.expects));
  return {
    ...box,
    status: 'empty',
    ...(last ? { last } : {}),
    ...(proof ? { stale: true } : {}),
    ...(isUnsigned ? { unsigned: true } : {}),
    ...(isAlone && !isUnsigned && isTheirs(box.expects, last) ? { goesOn: true } : {}),
  };
}

const theirs = new Set<Proof['reason']>([
  'not-answered',
  'not-chosen',
  'not-accepted',
  'not-seen-yet',
  'no-ruling',
  'no-delivery',
  'delivery-changed',
  'delivery-old',
]);

/** Whether a box is empty for something that the person says, and that another can say while they are not there. */
function isTheirs(expects: Expected, last?: Proof): boolean {
  if (last?.reason) return theirs.has(last.reason);
  if (expects.type === 'breakdown') return expects.holds === 'accepted';
  if (expects.type === 'mockups') return expects.holds === 'choices';
  return ['kit', 'delivery', 'questions'].includes(expects.type);
}

/** What it takes to read the boxes of a gate. */
async function toRead(project: Project, place: Place) {
  const checklist = await readChecklist(project, place);
  // What is behind is shown as it was: the project has moved on since.
  const state = await readState(project);
  const atWork = isAtWork(state, place);
  const waivers = (await wordsOf(project.root, place, checklist)).filter(({ act }) => act === 'waive');
  const [isOurs, isAlone] = [await ofAppIn(project.root), await isFree(project.root)];
  const small = await smallNow(project.root, place, checklist.boxes, atWork);
  const boxes = small ? checklist.boxes.filter(isAskedOf(small)) : checklist.boxes;
  return { ...checklist, boxes, state, atWork, waivers, isOurs, isAlone, ...(small ? { small } : {}) };
}

/** One box of a gate, without the time that it takes to read the others. */
export async function boxOfGate(
  project: Project,
  place: Place,
  isIt: (box: Box) => boolean,
): Promise<BoxSeen | undefined> {
  const { boxes, ...known } = await toRead(project, place);
  const box = boxes.find(isIt);
  return box && readBox(project.root, place, box, known);
}

/** Reads all the boxes, and the files that nobody let go. */
export const gateOf = (project: Project, place: Place): Promise<Gate> =>
  inOneReading(() => once(['gate', project, place], () => readGate(project, place)));

async function readGate(project: Project, place: Place): Promise<Gate> {
  const { root } = project;
  const { boxes: all, ...known } = await toRead(project, place);
  // The first ones: they say what is known of each file, and the boxes do not read it again.
  const strays = known.atWork ? [...(await straysOf(project)).keys()] : [];
  const boxes: BoxSeen[] = [];
  // One after the other: they read the same files, and the second one finds them read.
  for (const box of all) boxes.push(await readBox(root, place, box, known));
  const missing = boxes.filter(isLacking).map(({ id }) => id);
  // Read by the app and found the same, a proof is the same one: it is only signed.
  const said = boxes.map((box) => (box.last ? { ...box, last: unsigned(box.last) } : box));
  const print = createHash('sha256').update(JSON.stringify(said)).digest('hex');
  const moved = known.atWork ? await movedIn(root, known.state, known) : undefined;
  const isElsewhere = moved !== undefined && isMoved(moved);
  return {
    open: missing.length === 0 && strays.length === 0 && !isElsewhere,
    missing,
    strays,
    boxes,
    print,
    ...(known.small ? { small: known.small } : {}),
    ...(isElsewhere ? { moved } : {}),
  };
}

/** Refuses a gate that is closed, and names what is missing. */
export async function openGate(project: Project, place: Place): Promise<Gate> {
  const gate = await gateOf(project, place);
  if (!gate.open) {
    const moved = gate.moved ? linesOfMoved(gate.moved) : [];
    const why = [...gate.missing, ...gate.strays, ...moved].join(', ');
    throw new EngineError('closed', `The gate of ${placeName(place)} is closed: ${why}`);
  }
  return gate;
}

/** Writes in the state whether the gate is ready. The boxes decide, this only says it. */
export async function follow(project: Project, place: Place, moved: boolean): Promise<void> {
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

/** Changes one box, alone at work on the project. Nothing changes when there is nothing to write of it. */
export async function changeBox(
  project: Project,
  place: Place,
  id: string,
  prepare: (box: Box, checklist: Checklist, isFull: boolean) => Promise<Change | undefined>,
): Promise<void> {
  await alone(project.root, async () => {
    const { box, checklist } = await boxAtWork(project, place, id);
    // Out of date, a ticked box is empty too.
    const wasEmpty = box.status === 'empty' || (await gateOf(project, place)).missing.includes(id);
    const prepared = await prepare(box, checklist, !wasEmpty);
    if (!prepared) return;
    const { event, reason, ...change } = prepared;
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
