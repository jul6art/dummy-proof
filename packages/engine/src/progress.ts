import { realpath, stat } from 'node:fs/promises';
import { readLines } from './files.ts';
import type { Project } from './project.ts';
import { isAsIs, isDaily, smallIn } from './small.ts';
import { findState, placeAtWork } from './state.ts';

/** Where a project is: its stage, from 0 to 7, and its batch during the development. */
export interface Progress {
  stage: number;
  /** Nothing of a project is there yet: the person has not opened it, or its state is gone. */
  isNew?: true;
  batch?: { position: number; count: number };
  /** The person signed the last gate. */
  isDelivered?: true;
  /** Its first stages were taken as they were: nobody led it through them. */
  isAsIs?: true;
  /** The small batch at work, whatever the stage. */
  small?: { title: string };
  /** One small batch after the other, and none is at work: it waits for what the person wants changed. */
  isIdle?: true;
}

/**
 * Reads where the project of this folder is. A folder without a state is at the kickoff. Nothing comes back when
 * the folder is gone, or when its state is damaged, outside the project or newer than this engine.
 */
export async function readProgress(project: string): Promise<Progress | undefined> {
  try {
    const root = await realpath(project);
    if (!(await stat(root)).isDirectory()) return undefined;
    const state = await findState(root);
    if (!state) return { stage: 0, isNew: true };
    const { stage, batch, batches, status } = state;
    const place = placeAtWork(state);
    const title = 'batch' in place ? (await smallIn(root)).get(place.batch)?.title : undefined;
    const small = title === undefined ? {} : { small: { title } };
    if (stage < 4) return { stage };
    const asIs = (await isAsIs(root)) ? { isAsIs: true as const } : {};
    if (stage === 7)
      return { stage, ...(status === 'signed' ? { isDelivered: true } : {}), ...asIs, ...small };
    // The last one stays written once the development is behind.
    if (stage > 4) return { stage, ...asIs, ...small };
    if (title !== undefined) return { stage, ...asIs, ...small };
    if (await isDaily({ root }, state)) return { stage, ...asIs, isIdle: true };
    const position = batches.findIndex(({ id }) => id === batch) + 1;
    return { stage, ...asIs, ...(position ? { batch: { position, count: batches.length } } : {}) };
  } catch {
    return undefined;
  }
}

/** What no hook has said, and the end of a session: a cleared one ends too, and one that was replaced says it late. */
const ofNoHook = ['session/start', 'session/server', 'session/unheld', 'session/SessionEnd'];

/**
 * Which parts of the plugin have answered since the app started the agent: its hooks, which hold it to the gate, and its
 * server. After `since`, only what the hooks have said from then on counts.
 */
export async function connectionsOf(
  { root }: Project,
  since = '',
): Promise<{ hooks: boolean; server: boolean }> {
  const lines = await readLines(root, '.dummy-proof/journal.jsonl');
  const now = lines.slice(lines.findLastIndex(({ event }) => event === 'session/start') + 1);
  const isOfHook = ({ at, event }: (typeof now)[number]) =>
    String(event).startsWith('session/') && !ofNoHook.includes(String(event)) && String(at) >= since;
  return { hooks: now.some(isOfHook), server: now.some(({ event }) => event === 'session/server') };
}

/** Whether the app started the agent, and no hook has said anything since: nothing holds it. By hand, nobody can tell. */
export async function isUnheld(project: Project): Promise<boolean> {
  const lines = await readLines(project.root, '.dummy-proof/journal.jsonl');
  return lines.some(({ event }) => event === 'session/start') && !(await connectionsOf(project)).hooks;
}

/** Whether the agent asked something of the state since a place in the journal, and was refused: its hooks do not run. */
export async function unheldSince({ root }: Project, from: number): Promise<boolean> {
  const events = await readLines(root, '.dummy-proof/journal.jsonl');
  return events.slice(from).some(({ event }) => event === 'session/unheld');
}
