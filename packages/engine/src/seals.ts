// What the app has done to the gates of a project. The state is a file, and a program can say in it that a stage is over:
// it is, when the app wrote that the person signed it.
import { createHash } from 'node:crypto';
import { type Document, parseDocument } from 'yaml';
import { type Checklist, fileOf, type Place } from './checklist.ts';
import { read } from './files.ts';
import { canSign, isWatched, saidIn, sayOfApp } from './signed.ts';
import { placeAtWork, type State } from './state.ts';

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

/** What the state says, and that nobody has done from the app. */
export interface Moved {
  /** They are behind, and the person has not signed them. */
  stages: number[];
  /** They are done, and the app has not closed them. */
  batches: string[];
  /** The checklist at work is not the one that the app wrote. */
  checklist?: true;
}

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
  for (const { act, place, gate, checklist, places } of await saidIn(root)) {
    if (act === 'open') {
      closed.set(nameOf(place), false);
      marks.set(nameOf(place), checklist);
    } else if (act === 'close' || (act === 'sign' && typeof gate === 'string')) {
      closed.set(nameOf(place), true);
    } else if (act === 'own' && Array.isArray(places)) {
      for (const one of places) closed.set(nameOf(one), true);
    }
  }
  const isClosed = (place: Place) => closed.get(nameOf(place)) === true;
  const stages = Array.from({ length: state.stage + (state.status === 'signed' ? 1 : 0) }, (_, i) => i);
  return {
    stages: stages.filter((stage) => !isClosed({ stage })),
    batches: state.batches
      .filter(({ id, status }) => status === 'done' && !isClosed({ batch: id }))
      .map(({ id }) => id),
    ...(marks.get(nameOf(placeAtWork(state))) === markOf(document) ? {} : { checklist: true as const }),
  };
}

export const isMoved = ({ stages, batches, checklist }: Moved): boolean =>
  stages.length > 0 || batches.length > 0 || checklist === true;
