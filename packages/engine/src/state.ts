import type { Place } from './checklist.ts';
import { EngineError } from './errors.ts';
import { read, write } from './files.ts';
import type { Project } from './project.ts';

/** How the engine names the stages to the agent. */
export const stages: readonly string[] = [
  'the kickoff',
  'the planning',
  'the brand and the mockups',
  'the breakdown',
  'the development',
  'the delivery',
  'the go-live',
  'the showcase',
];

export type BatchStatus = 'todo' | 'in-progress' | 'gate-ready' | 'done' | 'reopened' | 'dropped';

/** Where a project is. Written for a person to read it too, in `.dummy-proof/state.json`. */
export interface State {
  schema: 1;
  /** From 0, the kickoff, to 7, the showcase. */
  stage: number;
  /**
   * `gate-ready` once every box is ticked or waived, then `signed` by the person: the last stage is over then. In a project
   * that goes on without them, the app closes it, and what is kept of the person says that nobody signed. The files decide,
   * this says it.
   */
  status: 'open' | 'gate-ready' | 'signed';
  /** The batch at work, or the last one that was. */
  batch?: string;
  batches: { id: string; status: BatchStatus }[];
  /** The batches that the person started with this one: they come after it by themselves, in this order. */
  next?: string[];
  /**
   * The batches that wait for an answer of a person who was away, each with the name of what it had changed in the stash of
   * git. The one at work is there when that did not go back by itself.
   */
  aside?: Record<string, string>;
  /** The person stopped the batches, or went back: the next one starts when they say so. */
  paused?: true;
  /** Since when the agent has been stopping without filling a box. The person is needed. */
  blocked?: string;
}

/** The gate at work: the one of the batch during the development, otherwise the one of the stage. */
export function placeAtWork({ stage, batches }: State): Place {
  const batch = batches.find(({ status }) => status === 'in-progress' || status === 'gate-ready');
  return batch ? { batch: batch.id } : { stage };
}

/** The stage whose rules hold now. A small batch after the delivery is made as in the development, and the stage stays where it is. */
export const stageNow = (state: State): number => ('batch' in placeAtWork(state) ? 4 : state.stage);

export const schema = 1;
const path = '.dummy-proof/state.json';
const statuses: unknown[] = ['open', 'gate-ready', 'signed'];
const batchStatuses: unknown[] = ['todo', 'in-progress', 'gate-ready', 'done', 'reopened', 'dropped'];

// Windows keeps a few names for its devices, whatever the folder.
const name = /^(?!(con|prn|aux|nul|com\d|lpt\d)$)[a-z0-9][a-z0-9-]*$/;
const longest = 64;

/** A name becomes the name of a file: nothing in it can lead elsewhere. */
export const isName = (value: unknown, most: number = longest): value is string =>
  typeof value === 'string' && value.length <= most && name.test(value);

export function checkName(value: unknown, most: number = longest): string {
  if (isName(value, most)) return value;
  const given = value === undefined ? 'there is none' : JSON.stringify(value).slice(0, 80);
  const rule = `small letters, digits and dashes, ${most} at most`;
  throw new EngineError('outside', `Not a name the engine accepts: ${given}. It is made of ${rule}`);
}

const isAside = (aside: unknown, ids: unknown[]): boolean =>
  Object.entries(Object(aside)).every(([id, work]) => ids.includes(id) && /^[\da-f]*$/.test(String(work)));

function isState(value: unknown): value is State {
  const {
    schema: written,
    stage,
    status,
    batch,
    batches,
    next,
    blocked,
    aside,
    paused,
  } = Object(value) as Record<string, unknown>;
  if (written !== schema || !statuses.includes(status) || !Array.isArray(batches)) return false;
  if (!Number.isInteger(stage) || (stage as number) < 0 || (stage as number) > 7) return false;
  const ids = batches.map((one: unknown) => (Object(one) as Record<string, unknown>).id);
  return (
    ids.every((id) => typeof id === 'string' && id.length <= longest && name.test(id)) &&
    new Set(ids).size === ids.length &&
    batches.every((one: { status?: unknown }) => batchStatuses.includes(one.status)) &&
    (batch === undefined || ids.includes(batch)) &&
    (next === undefined || (Array.isArray(next) && next.every((id) => ids.includes(id)))) &&
    (blocked === undefined || typeof blocked === 'string') &&
    (paused === undefined || paused === true) &&
    (aside === undefined || (typeof aside === 'object' && isAside(aside, ids)))
  );
}

export function parseState(text: string): State {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    // Said below.
  }
  const { schema: written } = Object(value) as Record<string, unknown>;
  if (typeof written === 'number' && written > schema) {
    throw new EngineError(
      'newer',
      `The state of this project is in version ${written}, and this engine reads version ${schema}: update it`,
    );
  }
  if (!isState(value)) throw new EngineError('damaged', `Not the state of a project: ${path}`);
  return value;
}

/** Reads the state as text, or nothing when the folder has none. */
export async function findState(root: string): Promise<State | undefined> {
  const text = await read(root, path);
  return text === undefined ? undefined : parseState(text);
}

export async function readState({ root }: Project): Promise<State> {
  const state = await findState(root);
  if (!state) throw new EngineError('no-project', `No project in this folder: ${root}`);
  return state;
}

export async function writeState(root: string, state: State): Promise<void> {
  await write(root, path, `${JSON.stringify(state, null, 2)}\n`);
}
