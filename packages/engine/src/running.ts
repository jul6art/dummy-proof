import type { Place } from './checklist.ts';
import { isLocked, read, remove } from './files.ts';
import type { Project } from './project.ts';

/** Where the programs that prove write: one runs at a time. */
export const raw = '.dummy-proof/proofs/raw';
export const lock: string = `${raw}/lock`;
export const running: string = `${raw}/running.json`;

export interface Running {
  place: Place;
  box: string;
  at: string;
}

async function markIn(root: string): Promise<Running | undefined> {
  try {
    const { place, box, at } = JSON.parse((await read(root, running)) ?? '');
    return typeof box === 'string' && typeof at === 'string' ? { place, box, at } : undefined;
  } catch {
    return undefined;
  }
}

/** The proof that runs now, whichever program takes it. */
export async function runningOf({ root }: Project): Promise<Running | undefined> {
  return (await isLocked(root, lock)) ? markIn(root) : undefined;
}

/** The proof that was cut before its end, by a program that was killed: its box says nothing of it. */
export async function cutOf({ root }: Pick<Project, 'root'>): Promise<Running | undefined> {
  return (await isLocked(root, lock)) ? undefined : markIn(root);
}

/** Has the proof that runs stop, whichever program takes it: nothing is recorded, and its box stays as it was. */
export const stopProof = ({ root }: Pick<Project, 'root'>): Promise<void> => remove(root, running);
