// How far the app went in each project: the last line that it signed in each file, and the last reference of its files. A
// project shows that a line is missing between two others, and not that its last ones are. This is kept out of the project, in
// the folder of the app, where another program can write too. So it is one list for all of them, signed as a whole: nobody
// takes out what it says of one project, or brings back what it said before, without the others.
import { basename, dirname, resolve } from 'node:path';
import { follow, read, write } from './files.ts';

export interface Head {
  /** The name of the project in all that is signed for it. */
  project: string;
  /** Its folder: a copy goes on by itself. Empty when another project has taken its place there. */
  root: string;
  /** The rank of the last line of each file. */
  lines: Record<string, number>;
  /** When the app signed the last reference of the files. */
  reference: number;
}

const isHead = (value: unknown): value is Head => {
  const { project, root, lines, reference } = Object(value) as Partial<Head>;
  return (
    [project, root].every((one) => typeof one === 'string') &&
    typeof reference === 'number' &&
    Object.values(Object(lines)).every((rank) => typeof rank === 'number')
  );
};

export function further(head: Head, to: Partial<Pick<Head, 'lines' | 'reference'>>): Head {
  const lines = { ...head.lines };
  for (const [file, rank] of Object.entries(to.lines ?? {})) lines[file] = Math.max(lines[file] ?? 0, rank);
  return { ...head, lines, reference: Math.max(head.reference, to.reference ?? 0) };
}

/** What is known of a project in one of its folders, as far as it went in any of them. */
export function farthest(heads: Head[], root: string): Head | undefined {
  const [first, ...others] = heads;
  return first && { ...others.reduce(further, first), root };
}

/** A list with one more. The project that was in its folder before is not there any more, and is not forgotten. */
export function withHead(heads: Head[], head: Head): Head[] {
  const others = heads.flatMap((one) => {
    if (one.project === head.project) return one.root === head.root || one.root === '' ? [] : [one];
    return [one.root === head.root ? { ...one, root: '' } : one];
  });
  return [...others, head];
}

/** What is known, then what is written beside: of two projects in one folder, the first one is there now. */
export function together(known: Head[], written: Head[]): Head[] {
  const isSame = (one: Head, other: Head) => one.project === other.project && one.root === other.root;
  const both = known.map((one) => written.filter((other) => isSame(one, other)).reduce(further, one));
  return [...both, ...written.filter((one) => !known.some((other) => isSame(one, other)))];
}

/** The folder of the app can be behind a link of the person. */
const placeOf = async (file: string): Promise<[string, string]> => {
  const folder = dirname(resolve(file));
  return [(await follow(folder)) ?? folder, basename(file)];
};

/** The list as it is written. Nobody has looked yet at who wrote it. */
export async function readHeads(file: string): Promise<{ heads: Head[] } | undefined> {
  try {
    const value: unknown = JSON.parse((await read(...(await placeOf(file)))) ?? '');
    const { heads } = Object(value) as { heads?: unknown };
    return Array.isArray(heads) && heads.every(isHead) ? (value as { heads: Head[] }) : undefined;
  } catch {
    // Not there, or not what the app wrote: nothing is known.
    return undefined;
  }
}

export const writeHeads = async (file: string, list: object): Promise<void> =>
  write(...(await placeOf(file)), `${JSON.stringify(list)}\n`);
