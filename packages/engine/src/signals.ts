// What is worth a sound, read in the journal: the engine and the plugin write there what happens, and nothing of what is
// said.
import { readLines } from './files.ts';
import type { Project } from './project.ts';

/** From the one that says the most to the one that says the least: of several at once, the first one is told. */
export const signals = ['blocked', 'waits', 'done', 'turn'] as const;
/** `done`: a stage or a batch is over. `turn`: the agent finished its turn. `waits`: it waits for the person. */
export type Signal = (typeof signals)[number];

function signalOf({ event, status, box, place }: Record<string, unknown>): Signal | undefined {
  switch (event) {
    // Without a box, it is the gate of the stage.
    case 'signed':
      return box === undefined && Object(place).stage !== undefined ? 'done' : undefined;
    case 'batch':
      return status === 'done' ? 'done' : undefined;
    case 'asked':
    case 'session/PermissionRequest':
      return 'waits';
    // Stopped by an error of its service, it goes no further by itself.
    case 'blocked':
    case 'session/StopFailure':
      return 'blocked';
    case 'session/Stop':
      return 'turn';
    default:
      return undefined;
  }
}

/** What the person did, or the agent at work again: what was told before that is over. */
const moves = [
  'ruled',
  'kept',
  'waived',
  'session/UserPromptSubmit',
  'session/PostToolBatch',
  'session/start',
];

/** What the lines of a journal tell from one of them on. The end of a turn says nothing new when it waits, or is stuck. */
export function signalsIn(events: Record<string, unknown>[], from: number): Signal[] {
  let isTold = false;
  return events.flatMap((line, i) => {
    if (moves.includes(String(line.event))) isTold = false;
    const signal = signalOf(line);
    if (!signal || (signal === 'turn' && isTold)) return [];
    if (signal === 'waits' || signal === 'blocked') isTold = true;
    return i >= from ? [signal] : [];
  });
}

/** What happened since a line of the journal, and the line it goes to now. Without a line, only that one. */
export async function signalsSince(
  { root }: Project,
  from?: number,
): Promise<{ told: Signal[]; until: number }> {
  const events = await readLines(root, '.dummy-proof/journal.jsonl');
  return { told: from === undefined ? [] : signalsIn(events, from), until: events.length };
}
