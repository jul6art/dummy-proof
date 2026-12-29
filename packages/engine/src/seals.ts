// What the app has done to the gates of a project. The state is a file, and a program can say in it that a stage is over:
// it is, when the app wrote that the person signed it.
import { createHash } from 'node:crypto';
import { type Document, parseDocument } from 'yaml';
import { type Checklist, fileOf, type Place } from './checklist.ts';
import { read } from './files.ts';
import { rulingsFile } from './rulings.ts';
import { canSign, goneFrom, isHeadless, isWatched, personFile, saidIn, sayOfApp } from './signed.ts';
import { placeAtWork, type State } from './state.ts';
import { isReferenceMoved } from './strays.ts';

/** What a checklist asks for, and since when. Its boxes can be ticked: they cannot be other ones. */
export function markOf(document: Document): string {
  const { since, boxes } = Object(document.toJS()) as { since?: unknown; boxes?: unknown };
  const its = (Array.isArray(boxes) ? boxes : []).map((box) => {
    const { id, label, expects } = Object(box) as Record<string, unknown>;
    return [id, label, expects];
  });
  return createHash('sha256')
    .update(JSON.stringify([since, its]))
    .digest('hex');
}

/** Keeps what a checklist asks for, each time the app writes it. The gate of the place is open again. */
export async function seal(root: string, place: Place): Promise<void> {
  if (!canSign()) return;
  const document = parseDocument((await read(root, fileOf(place))) ?? '');
  await sayOfApp(root, 'open', { place, checklist: markOf(document) });
}

/** The same, for a gate that the app has never opened: its checklist is the one of a project that the person takes on. */
export async function sealFirst(root: string, place: Place): Promise<void> {
  const isKnown = (await saidIn(root)).some(
    (one) => one.act === 'open' && nameOf(one.place) === nameOf(place),
  );
  if (!isKnown) await seal(root, place);
}

/** What the state says, and that nobody has done from the app. */
export interface Moved {
  /** They are behind, and the person has not signed them. */
  stages: number[];
  /** They are done, and the app has not closed them. */
  batches: string[];
  /** The checklist at work is not the one that the app wrote. */
  checklist?: true;
  /** Batches of the breakdown that they signed: nobody will do them, and the person did not take them out. */
  out?: string[];
  /** What the files were when the stage started is not what the app wrote. */
  reference?: true;
  /** What the app signed, and that is not in its files any more. */
  gone?: string[];
  /** The app does not know how far it went here: the last lines can be missing, and nothing says so. */
  head?: true;
}

const listIn = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const nameOf = (place: unknown): string => {
  const { stage, batch } = Object(place) as { stage?: unknown; batch?: unknown };
  return JSON.stringify([stage ?? null, batch ?? null]);
};

/** Compares the state with what the app has signed. Nothing by hand: there is nothing to compare with. */
export async function movedIn(
  root: string,
  state: State,
  { document }: Pick<Checklist, 'document'>,
): Promise<Moved> {
  if (!isWatched()) return { stages: [], batches: [] };
  const [closed, marks] = [new Map<string, boolean>(), new Map<string, unknown>()];
  /** The batches of the breakdown, and the ones that the person took out of it. */
  const [planned, dropped] = [new Set<unknown>(), new Set<unknown>()];
  for (const line of await saidIn(root)) {
    const { act, place, gate, checklist } = line;
    if (act === 'open') {
      closed.set(nameOf(place), false);
      marks.set(nameOf(place), checklist);
    } else if (act === 'close' || (act === 'sign' && typeof gate === 'string')) {
      closed.set(nameOf(place), true);
      for (const id of listIn(line.plan)) planned.add(id);
    } else if (act === 'return') {
      for (const batch of listIn(line.undone)) closed.set(nameOf({ batch }), false);
    } else if (act === 'accept') {
      const change = Object(line.change) as Record<string, unknown>;
      for (const id of listIn(change.added)) planned.add(id);
      for (const id of listIn(change.reopened)) dropped.delete(id);
      for (const id of listIn(change.dropped)) dropped.add(id);
    } else if (act === 'take-out' && line.isDropped === true) {
      dropped.add(line.batch);
    } else if (act === 'small') {
      planned.add(line.batch);
    } else if (act === 'drop-small') {
      dropped.add(line.batch);
    } else if (act === 'enter' || act === 'catch-up') {
      // Taken as it is, the project starts after these. The person who goes back to them goes through each one.
      for (const stage of [0, 1, 2, 3]) closed.set(nameOf({ stage }), act === 'enter');
    } else if (act === 'own') {
      for (const one of listIn(line.places)) closed.set(nameOf(one), true);
      for (const id of listIn(line.plan)) planned.add(id);
      for (const id of listIn(line.out)) dropped.add(id);
    }
  }
  const isClosed = (place: Place) => closed.get(nameOf(place)) === true;
  const stages = Array.from({ length: state.stage + (state.status === 'signed' ? 1 : 0) }, (_, i) => i);
  const isThere = (id: unknown) => state.batches.some((one) => one.id === id && one.status !== 'dropped');
  const all = new Set([...planned, ...state.batches.map(({ id }) => id)]);
  const out = [...all].filter((id) => !isThere(id) && !dropped.has(id)).map(String);
  const gone = [...(await goneFrom(root, personFile)), ...(await goneFrom(root, rulingsFile))];
  return {
    stages: stages.filter((stage) => !isClosed({ stage })),
    batches: state.batches
      .filter(({ id, status }) => status === 'done' && !isClosed({ batch: id }))
      .map(({ id }) => id),
    ...(marks.get(nameOf(placeAtWork(state))) === markOf(document) ? {} : { checklist: true as const }),
    ...(out.length > 0 ? { out } : {}),
    ...((await isReferenceMoved(root)) ? { reference: true as const } : {}),
    ...(gone.length > 0 ? { gone } : {}),
    ...((await isHeadless(root)) ? { head: true as const } : {}),
  };
}

/** In one line each, for who reads them in a terminal or in a message to the agent. */
export const linesOfMoved = ({ stages, batches, checklist, out, reference, gone, head }: Moved): string[] => [
  ...stages.map((stage) => `the stage ${stage} was not closed`),
  ...batches.map((id) => `the batch ${id} was not closed`),
  ...(checklist ? ['its checklist was changed'] : []),
  ...(out ?? []).map((id) => `the batch ${id} is out of the breakdown`),
  ...(reference ? ['the reference of its files was changed'] : []),
  ...(gone ? [`${gone.length} lines of the app were taken out`] : []),
  ...(head ? ['the app does not know how far it went here'] : []),
];

export const isMoved = (moved: Moved): boolean => linesOfMoved(moved).length > 0;
