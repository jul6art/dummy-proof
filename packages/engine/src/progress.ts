import { realpath, stat } from 'node:fs/promises';
import { readLines } from './files.ts';
import type { Project } from './project.ts';
import { findState } from './state.ts';

/** Where a project is: its stage, from 0 to 7, and its batch during the development. */
export interface Progress {
  stage: number;
  batch?: { position: number; count: number };
  /** The person signed the last gate. */
  isDelivered?: true;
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
    if (!state) return { stage: 0 };
    const { stage, batch, batches, status } = state;
    if (stage === 7) return { stage, ...(status === 'signed' ? { isDelivered: true } : {}) };
    // The last one stays written once the development is behind.
    if (stage !== 4) return { stage };
    const position = batches.findIndex(({ id }) => id === batch) + 1;
    return position ? { stage, batch: { position, count: batches.length } } : { stage };
  } catch {
    return undefined;
  }
}

/**
 * Which parts of the plugin have answered since the app started the agent: its hooks, which hold it to the gate, and its
 * server. The end of a session says nothing: a cleared one ends too, and its server stays.
 */
export async function connectionsOf({ root }: Project): Promise<{ hooks: boolean; server: boolean }> {
  const events = (await readLines(root, '.dummy-proof/journal.jsonl')).map(({ event }) => event);
  const start = events.lastIndexOf('session/start');
  const since = events.slice(start + 1);
  return { hooks: since.includes('session/SessionStart'), server: since.includes('session/server') };
}

/** Whether the agent asked something of the state since a place in the journal, and was refused: its hooks do not run. */
export async function unheldSince({ root }: Project, from: number): Promise<boolean> {
  const events = await readLines(root, '.dummy-proof/journal.jsonl');
  return events.slice(from).some(({ event }) => event === 'session/unheld');
}
