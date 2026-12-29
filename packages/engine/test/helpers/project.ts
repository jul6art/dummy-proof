import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type BoxTemplate,
  createProject,
  type Documents,
  type Expected,
  type Project,
} from '@dummy-proof/engine';
import { afterAll, beforeAll, onTestFinished } from 'vitest';

/** A box that asks for a file every project of the tests has. */
export const box = (id: string, expects: Expected = { type: 'file', path: 'ready.md' }): BoxTemplate => ({
  id,
  label: { en: `The box ${id}`, fr: `La case ${id}` },
  expects,
});

/** How a program that is killed ends, with its code and its signal: Windows has none. */
export const killed: unknown[] = process.platform === 'win32' ? [1, null] : [null, 'SIGKILL'];

const remove = (path: string): Promise<void> => rm(path, { recursive: true, force: true, maxRetries: 10 });
/** The folders that stay until the last test of their file. */
let ofAll: string[] | undefined;
export async function folder(): Promise<string> {
  const path = await realpath(await mkdtemp(join(tmpdir(), 'engine-')));
  if (ofAll) ofAll.push(path);
  else onTestFinished(() => remove(path));
  return path;
}

/** What all the tests of a file start from. It is made before them, in a time of its own: none of them pays for it. */
export function forAll<T>(make: () => Promise<T>): () => T {
  const folders: string[] = [];
  let made: T;
  beforeAll(async () => {
    ofAll = folders;
    try {
      made = await make();
    } finally {
      ofAll = undefined;
    }
  }, 240_000);
  afterAll(() => Promise.all(folders.map(remove)));
  return () => made;
}

/** A project at the kickoff, whose gate has two boxes unless it is told otherwise. */
export async function start(
  documents: Documents = 'repository',
  checklist: BoxTemplate[] = [box('one'), box('two')],
): Promise<Project> {
  const root = await folder();
  await writeFile(join(root, 'ready.md'), 'Ready\n');
  return createProject(root, { documents, checklist });
}

export const file = (project: Project, path: string): string => join(project.root, '.dummy-proof', path);
export const text = (project: Project, path: string): Promise<string> =>
  readFile(file(project, path), 'utf8');
export const put = (project: Project, path: string, content: string): Promise<void> =>
  writeFile(file(project, path), content);
