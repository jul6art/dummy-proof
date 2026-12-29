// What was put right in a project without the person. They read it in the app, with what was there before.
import { append, readLines } from './files.ts';
import type { Project } from './project.ts';

/** What was put right without the person, with what was there before: they read it in the app. */
const file = '.dummy-proof/repairs.jsonl';
/** One thing that was put right. */
export interface Repaired {
  at: string;
  repair: 'empty' | 'packs';
  field: string;
  /** What was there, as it was written. */
  before: string;
}

/** What was put right without the person, the oldest first. */
export async function repairedIn({ root }: Pick<Project, 'root'>): Promise<Repaired[]> {
  return (await readLines(root, file)).flatMap(({ at, repair, field, before }) =>
    [at, field, before].every((one) => typeof one === 'string') && (repair === 'empty' || repair === 'packs')
      ? [{ at, repair, field, before } as Repaired]
      : [],
  );
}

export const keepRepair = (root: string, one: Repaired): Promise<void> => append(root, file, one);
