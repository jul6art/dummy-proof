// How far the app went in each project: the last line that it signed in each file, and the last reference of its files. A
// project shows that a line is missing between two others, and not that its last ones are. This is kept out of the project,
// in the folder of the app, a file for each one: another program can write there too, so the app signs it as the rest.
import { createHash } from 'node:crypto';
import { readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { follow, read, write } from './files.ts';

export interface Head {
  /** The name of the project in all that is signed for it. */
  project: string;
  /** Its folder. A copy goes on by itself. */
  root: string;
  /** The rank of the last line of each file. */
  lines: Record<string, number>;
  /** When the app signed the last reference of the files. */
  reference: number;
}

/** Everything as far as the ones that went the farthest. */
export function farthest(heads: Head[]): Head | undefined {
  const [first, ...others] = heads;
  return first && others.reduce((all, one) => further(all, one), first);
}

export function further(head: Head, to: Partial<Pick<Head, 'lines' | 'reference'>>): Head {
  const lines = { ...head.lines };
  for (const [file, rank] of Object.entries(to.lines ?? {})) lines[file] = Math.max(lines[file] ?? 0, rank);
  return { ...head, lines, reference: Math.max(head.reference, to.reference ?? 0) };
}

const nameFor = (root: string): string =>
  `${createHash('sha256').update(root).digest('hex').slice(0, 32)}.json`;

/** The folder of the app can be behind a link of the person. */
const reallyAt = async (folder: string): Promise<string> => (await follow(resolve(folder))) ?? folder;

async function readOne(folder: string, name: string): Promise<object | undefined> {
  try {
    return Object(JSON.parse((await read(await reallyAt(folder), name)) ?? '')) as object;
  } catch {
    // Not there, or not what the app wrote: nothing is known.
    return undefined;
  }
}

/** What is written for the project of a folder. Nobody has looked yet at who wrote it. */
export const readHead = (folder: string, root: string): Promise<object | undefined> =>
  readOne(folder, nameFor(root));

/** What is written for all of them, for a project that has another folder now. */
export async function readHeads(folder: string): Promise<object[]> {
  const names = await readdir(folder).catch(() => []);
  const all = await Promise.all(
    names.filter((name) => name.endsWith('.json')).map((name) => readOne(folder, name)),
  );
  return all.filter((one) => one !== undefined);
}

export const writeHead = async (folder: string, root: string, head: object): Promise<void> =>
  write(await reallyAt(folder), nameFor(root), `${JSON.stringify(head)}\n`);

export const removeHead = (folder: string, root: string): Promise<void> =>
  rm(join(folder, nameFor(root)), { force: true });
