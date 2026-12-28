import type { Place } from './checklist.ts';
import { isLocked, read } from './files.ts';
import type { Project } from './project.ts';

/** Where the programs that prove write: one runs at a time. */
export const raw = '.dummy-proof/proofs/raw';
export const lock: string = `${raw}/lock`;
export const running: string = `${raw}/running.json`;

/** The proof that runs now, whichever program takes it. */
export async function runningOf({
  root,
}: Project): Promise<{ place: Place; box: string; at: string } | undefined> {
  if (!(await isLocked(root, lock))) return undefined;
  try {
    const { place, box, at } = JSON.parse((await read(root, running)) ?? '');
    return typeof box === 'string' && typeof at === 'string' ? { place, box, at } : undefined;
  } catch {
    return undefined;
  }
}
