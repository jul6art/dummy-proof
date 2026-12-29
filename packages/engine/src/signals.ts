// What is worth a sound, read in the journal: the engine and the plugin write there what happens, and nothing of what is
// said.
import { readLines } from './files.ts';
import type { Project } from './project.ts';

/** From the one that says the most to the one that says the least: of several at once, the first one is told. */
export const signals = ['blocked', 'waits', 'done', 'turn'] as const;
/** `done`: a stage or a batch is over. `turn`: the agent finished its turn. `waits`: it waits for the person. */
export type Signal = (typeof signals)[number];

/** What a line tells. `isWorking`: the agent is in the middle of its turn. */
function signalOf(
  { event, status, box, place }: Record<string, unknown>,
  isWorking: boolean,
): Signal | undefined {
  switch (event) {
    // The stage is over, and nobody signed it.
    case 'passed':
      return 'done';
    // Without a box, it is the gate of the stage.
    case 'signed':
      return box === undefined && Object(place).stage !== undefined ? 'done' : undefined;
    case 'batch':
      return status === 'done' ? 'done' : undefined;
    case 'asked':
    // The app took the screens of a batch: the person looks at them.
    case 'taken':
    case 'session/PermissionRequest':
      return 'waits';
    // Stopped by an error of its service, it goes no further by itself.
    case 'blocked':
    case 'session/StopFailure':
      return 'blocked';
    case 'session/Stop':
      return 'turn';
    // Over without a word of its end: nobody is at work any more.
    case 'session/SessionEnd':
      return isWorking ? 'turn' : undefined;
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

const over = ['Stop', 'StopFailure', 'Interrupt', 'SessionEnd', 'start'].map((one) => `session/${one}`);

/** What the lines of a journal tell from one of them on. The end of a turn says nothing new when it waits, or is stuck. */
export function signalsIn(events: Record<string, unknown>[], from: number): Signal[] {
  let [isTold, isWorking] = [false, false];
  return events.flatMap((line, i) => {
    const event = String(line.event);
    if (moves.includes(event)) isTold = false;
    const signal = signalOf(line, isWorking);
    if (event === 'session/UserPromptSubmit') isWorking = true;
    else if (over.includes(event)) isWorking = false;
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
