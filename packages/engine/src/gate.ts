import { createHash, randomBytes } from 'node:crypto';
import { parse, stringify } from 'yaml';
import {
  type Box,
  format,
  type Place,
  type ProofType,
  readChecklist,
  samePlace,
  writeBox,
} from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone, append, read, readLines, write } from './files.ts';
import type { Project } from './project.ts';
import { checkName, readState, writeState } from './state.ts';

/** What the engine read, for one box. The kind of proof adds what it has to say: a count, a score, a file. */
export interface Proof {
  place: Place;
  box: string;
  type: ProofType;
  at: string;
  passed: boolean;
  [detail: string]: unknown;
}

export interface Gate {
  /** Never "almost": every box is ticked or waived. */
  open: boolean;
  /** The boxes that are not. */
  missing: string[];
  boxes: Box[];
  /** The mark of all that is above, proofs included: the person signs this, and nothing that is written later. */
  print: string;
}

export const personFile = '.dummy-proof/person.jsonl';
export const placeName = (place: Place): string =>
  'batch' in place ? `the batch ${place.batch}` : `the stage ${place.stage}`;

export async function log({ root }: Project, event: string, about: object = {}): Promise<void> {
  await append(root, '.dummy-proof/journal.jsonl', { at: new Date().toISOString(), event, ...about });
}

function isProof(value: unknown, place: Place, { id, expects }: Box): value is Proof {
  const { place: its, box, type, at, passed } = Object(value) as Record<string, unknown>;
  return (
    passed === true &&
    box === id &&
    type === expects.type &&
    samePlace(place, its) &&
    typeof at === 'string' &&
    !Number.isNaN(Date.parse(at))
  );
}

/** What the proof of a box says, when it is one. */
async function readProof({ root }: Project, place: Place, box: Box): Promise<string | undefined> {
  try {
    const text = await read(root, `.dummy-proof/proofs/${checkName(box.proof, 100)}.yaml`);
    return text !== undefined && isProof(parse(text), place, box) ? text : undefined;
  } catch {
    return undefined;
  }
}

/** Reads the boxes, and believes none of them: a ticked box has its proof, a waived one the word of the person. */
export async function gateOf(project: Project, place: Place): Promise<Gate> {
  const checklist = await readChecklist(project, place);
  const waived = new Set(
    (await readLines(project.root, personFile))
      .filter((line) => line.act === 'waive' && samePlace(place, line.place))
      .map(({ box }) => box),
  );
  const read = await Promise.all(
    checklist.boxes.map(async (box): Promise<{ box: Box; proof?: string }> => {
      const { proof: _, ...rest } = box;
      if (box.status === 'waived' && waived.has(box.id)) return { box: { ...rest, status: 'waived' } };
      const proof = box.status === 'ticked' ? await readProof(project, place, box) : undefined;
      return proof === undefined ? { box: { ...rest, status: 'empty' } } : { box, proof };
    }),
  );
  const boxes = read.map(({ box }) => box);
  const missing = boxes.filter(({ status }) => status === 'empty').map(({ id }) => id);
  const print = createHash('sha256').update(JSON.stringify(read)).digest('hex');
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
async function follow(project: Project, place: Place): Promise<void> {
  const [{ open }, state] = [await gateOf(project, place), await readState(project)];
  if ('batch' in place) {
    const batch = state.batches.find(({ id }) => id === place.batch);
    if (batch?.status === 'in-progress' || batch?.status === 'gate-ready') {
      batch.status = open ? 'gate-ready' : 'in-progress';
    }
  } else if (place.stage === state.stage) {
    state.status = open ? 'gate-ready' : 'open';
  }
  await writeState(project.root, state);
}

/** What a change of box writes in it, and what the journal says of it. */
export interface Change extends Pick<Box, 'status' | 'proof'> {
  event: string;
}

/** Changes one box, alone at work on the project. */
export async function changeBox(
  project: Project,
  place: Place,
  id: string,
  prepare: (box: Box) => Promise<Change>,
): Promise<void> {
  checkName(id);
  await alone(project.root, async () => {
    await readState(project);
    const checklist = await readChecklist(project, place);
    const box = checklist.boxes.find((one) => one.id === id);
    if (!box) throw new EngineError('unknown', `No box ${id} in the gate of ${placeName(place)}`);
    const { event, ...change } = await prepare(box);
    await writeBox(project, place, checklist, id, change);
    await follow(project, place);
    await log(project, event, { place, box: id, ...(change.proof ? { proof: change.proof } : {}) });
  });
}

/** Ticks a box: only a proof does, the one this box expects. */
export async function tick(project: Project, place: Place, id: string, proof: Proof): Promise<void> {
  await changeBox(project, place, id, async (box) => {
    if (!isProof(proof, place, box)) {
      throw new EngineError('unproven', `Not a proof of the box ${id}: it expects ${box.expects.type}`);
    }
    // Readable, and never the same twice.
    const name = `${id}-${proof.at.replace(/\D/g, '').slice(0, 14)}-${randomBytes(3).toString('hex')}`;
    await write(project.root, `.dummy-proof/proofs/${name}.yaml`, stringify(proof, format));
    return { event: 'ticked', status: 'ticked', proof: name };
  });
}
