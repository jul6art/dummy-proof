import { type Document, isMap, parseDocument, stringify } from 'yaml';
import { EngineError } from './errors.ts';
import { read, write } from './files.ts';
import type { Project } from './project.ts';
import { checkName } from './state.ts';

/** What can prove a box. Nothing here means "the agent says so". */
export type ProofType = 'tests' | 'command' | 'score' | 'file' | 'capture' | 'signature';
const types: unknown[] = ['tests', 'command', 'score', 'file', 'capture', 'signature'];

/** A box as a pack writes it. The engine reads the kind of its proof; the rest of what it expects goes with it. */
export interface BoxTemplate {
  /** The same for ever: the proofs and the waivers name the box by it. */
  id: string;
  /** Its text, in one language or in each: `{ en: …, fr: … }`. */
  label: string | Record<string, string>;
  expects: { type: ProofType; [parameter: string]: unknown };
}

export interface Box extends BoxTemplate {
  status: 'empty' | 'ticked' | 'waived';
  /** The name of the proof that ticked it. */
  proof?: string;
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
    if (!types.includes((Object(expects) as Record<string, unknown>).type)) {
      throw damaged(`The box ${id} expects no proof the engine knows`);
    }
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

export async function writeChecklist(
  root: string,
  place: Place,
  about: Record<string, unknown>,
  boxes: Box[],
): Promise<void> {
  await write(root, fileOf(place), stringify({ ...place, ...about, boxes }, format));
}

export interface Checklist {
  boxes: Box[];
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
  const { boxes } = document.toJS() as Record<string, unknown>;
  if (boxes === undefined) throw new EngineError('unknown', `No checklist yet: ${path}`);
  return { boxes: checkTemplates(boxes, path) as Box[], document };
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
