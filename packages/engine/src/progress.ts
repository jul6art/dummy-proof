import { constants } from 'node:fs';
import { open, realpath, stat } from 'node:fs/promises';
import { join, sep } from 'node:path';

/** Where a project is: its stage, from 0 to 7, and its batch during the development. */
export interface Progress {
  stage: number;
  batch?: { position: number; count: number };
}

const schema = 1;
/** Far more than a state needs: past it, the file is something else. */
const longest = 1024 * 1024;

function whole(value: unknown, from: number, to: number): value is number {
  return Number.isInteger(value) && (value as number) >= from && (value as number) <= to;
}

function check(state: unknown): Progress | undefined {
  if (typeof state !== 'object' || state === null) return undefined;
  const { schema: written, stage, batch } = state as Record<string, unknown>;
  if (written !== schema || !whole(stage, 0, 7)) return undefined;
  if (batch === undefined) return { stage };
  const { position, count } = Object(batch) as Record<string, unknown>;
  if (!whole(count, 1, Number.MAX_SAFE_INTEGER) || !whole(position, 1, count)) return undefined;
  return { stage, batch: { position, count } };
}

/** Reads a file of the project, wherever its links lead as long as they stay inside. */
async function readInside(root: string, path: string): Promise<string | undefined> {
  const file = await realpath(join(root, path));
  if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) return undefined;
  // Without waiting: opening a pipe would last until somebody writes to it.
  const handle = await open(file, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const found = await handle.stat();
    return found.isFile() && found.size <= longest ? await handle.readFile('utf8') : undefined;
  } finally {
    await handle.close();
  }
}

/**
 * Reads where the project of this folder is. A folder without a state is at the kickoff. Nothing comes back when
 * the folder is gone, or when its state is damaged, outside the project or newer than this engine.
 */
export async function readProgress(project: string): Promise<Progress | undefined> {
  let root: string;
  try {
    root = await realpath(project);
    if (!(await stat(root)).isDirectory()) return undefined;
  } catch {
    return undefined;
  }
  try {
    const state = await readInside(root, join('.dummy-proof', 'state.json'));
    return state === undefined ? undefined : check(JSON.parse(state));
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? { stage: 0 } : undefined;
  }
}
