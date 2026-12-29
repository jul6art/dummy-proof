import { type Document, isMap, isSeq, parseDocument, stringify } from 'yaml';
import { EngineError } from './errors.ts';
import { type Expected, wrongIn } from './expected.ts';
import { read, write } from './files.ts';
import type { IdentityField } from './identity.ts';
import { ownIn } from './online.ts';
import { type Project, readSheet } from './project.ts';
import { seal } from './seals.ts';
import { checkName } from './state.ts';

/** A box as a pack writes it. */
export interface BoxTemplate {
  /** The same for ever: the proofs and the waivers name the box by it. */
  id: string;
  /** Its text, in one language or in each: `{ en: …, fr: … }`. */
  label: string | Record<string, string>;
  expects: Expected;
  /**
   * The box is for the projects whose identity sheet says this, or one of these, or that say nothing when it is what is
   * usual.
   */
  when?: Partial<Record<IdentityField, string | string[]>>;
  /** The box that it comes before, by its id. It comes after all of them otherwise: a deployment waits for what is before it. */
  before?: string;
  /** What it is in a project that the person took on with its code. In a batch, for the foundation alone. */
  adopted?: Pick<BoxTemplate, 'label' | 'expects'>;
}

/** The boxes of a project that had code before, or of its foundation. */
export const adoptedBoxes = (boxes: BoxTemplate[]): BoxTemplate[] =>
  boxes.map(({ adopted, ...box }) => ({ ...box, ...adopted }));

export interface Box extends BoxTemplate {
  status: 'empty' | 'ticked' | 'waived';
  /** The name of the proof that ticked it. */
  proof?: string;
  /** It asks for something that only the person does, out of this computer, and not for something to read. */
  isDeed?: boolean;
}

/** What a checklist is the gate of: a stage, or a batch. */
export type Place = { stage: number } | { batch: string };

/** The options of every file: long lines stay whole, so that a change of one word is a change of one line. */
export const format: { lineWidth: 0 } = { lineWidth: 0 };

/** Checks the names too: a place comes from the caller, and becomes a path. */
export function fileOf(place: Place): string {
  if (typeof place !== 'object' || place === null) {
    throw new EngineError('outside', `Not a stage nor a batch: ${JSON.stringify(place)}`);
  }
  if ('batch' in place) return `.dummy-proof/batches/${checkName(place.batch)}/batch.yaml`;
  if (Number.isInteger(place.stage) && place.stage >= 0 && place.stage <= 7) {
    return `.dummy-proof/stages/${place.stage}.yaml`;
  }
  throw new EngineError('outside', `Not a stage: ${JSON.stringify(place.stage)}`);
}

export const placeName = (place: Place): string =>
  'batch' in place ? `the batch ${place.batch}` : `the stage ${place.stage}`;

export const samePlace = (a: Place, b: unknown): boolean => {
  const { stage, batch } = Object(b) as Record<string, unknown>;
  return 'batch' in a ? a.batch === batch && stage === undefined : a.stage === stage && batch === undefined;
};

function isLabel(value: unknown): boolean {
  const texts = typeof value === 'string' ? [value] : Object.values(Object(value) as object);
  return texts.length > 0 && texts.every((text) => typeof text === 'string' && text.trim() !== '');
}

function checkTemplates(value: unknown, where: string): BoxTemplate[] {
  const damaged = (why: string) => new EngineError('damaged', `${why}: ${where}`);
  // An empty list would be a gate that is always open.
  if (!Array.isArray(value) || value.length === 0) throw damaged('A checklist has at least one box');
  const ids = value.map((one: unknown) => checkName((Object(one) as Record<string, unknown>).id));
  if (new Set(ids).size < ids.length) throw damaged('A box is there twice');
  for (const { id, label, expects } of value as Record<string, unknown>[]) {
    if (!isLabel(label)) throw damaged(`The box ${id} has no label`);
    const wrong = wrongIn(expects);
    if (wrong) throw damaged(`The box ${id} expects ${wrong}`);
  }
  return value as BoxTemplate[];
}

/** A checklist of a pack, made the project's own: the pack can change, this one does not. */
export function instantiate(templates: BoxTemplate[], where: string): Box[] {
  return checkTemplates(templates, where).map(({ id, label, expects }) => ({
    id,
    label,
    expects,
    status: 'empty',
  }));
}

/** Every box is empty, from now on. */
export function emptied(document: Document): void {
  const boxes = document.get('boxes');
  if (!isSeq(boxes)) return;
  boxes.items.forEach((_, i) => {
    document.setIn(['boxes', i, 'status'], 'empty');
    document.deleteIn(['boxes', i, 'proof']);
  });
  document.set('since', new Date().toISOString());
}

export async function writeChecklist(root: string, place: Place, boxes: Box[]): Promise<void> {
  await write(root, fileOf(place), stringify({ ...place, since: new Date().toISOString(), boxes }, format));
  await seal(root, place);
}

export interface Checklist {
  boxes: Box[];
  /** When it was given to the project. What was proven, signed or waived before says nothing of it. */
  since: string;
  /** Everything else in the file, in the order it was written. */
  document: Document;
}

export async function readChecklist({ root }: Project, place: Place): Promise<Checklist> {
  const path = fileOf(place);
  const text = await read(root, path);
  if (text === undefined) throw new EngineError('unknown', `No checklist here: ${path}`);
  const document = parseDocument(text);
  if (document.errors.length > 0 || !isMap(document.contents)) {
    throw new EngineError('damaged', `Not a checklist: ${path}`);
  }
  const { boxes, since } = document.toJS() as Record<string, unknown>;
  if (boxes === undefined) throw new EngineError('unknown', `No checklist yet: ${path}`);
  if (typeof since !== 'string' || Number.isNaN(Date.parse(since))) {
    throw new EngineError('damaged', `A checklist says since when: ${path}`);
  }
  const [all, sheet] = [checkTemplates(boxes, path) as Box[], await readSheet(root)];
  // What a box leaves to the project is read in its sheet each time: said otherwise, it needs another proof.
  const own = all.map((box): Box => {
    const expects = ownIn(box.expects, sheet, place, box.id);
    const isDeed = box.expects.type === 'step' && expects.type === 'signature' && !expects.of;
    return { ...box, expects, ...(isDeed ? { isDeed } : {}) };
  });
  return { boxes: own, since, document };
}

/** The box of a checklist, by its name. */
export function boxOf({ boxes }: Checklist, place: Place, id: string): Box {
  const box = boxes.find((one) => one.id === checkName(id));
  if (!box) throw new EngineError('unknown', `No box ${id} in the gate of ${placeName(place)}`);
  return box;
}

/** Changes one box, and leaves the rest of the file as it was written, comments included. */
export async function writeBox(
  { root }: Project,
  place: Place,
  { boxes, document }: Checklist,
  id: string,
  change: Pick<Box, 'status' | 'proof'>,
): Promise<void> {
  const at = ['boxes', boxes.findIndex((box) => box.id === id)];
  document.setIn([...at, 'status'], change.status);
  if (change.proof) document.setIn([...at, 'proof'], change.proof);
  else document.deleteIn([...at, 'proof']);
  await write(root, fileOf(place), document.toString(format));
}
