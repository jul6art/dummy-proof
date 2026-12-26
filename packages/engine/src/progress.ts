import { realpath, stat } from 'node:fs/promises';
import { readLines } from './files.ts';
import type { Project } from './project.ts';
import { findState } from './state.ts';

/** Where a project is: its stage, from 0 to 7, and its batch during the development. */
export interface Progress {
  stage: number;
  batch?: { position: number; count: number };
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
    const { stage, batch, batches } = state;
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
