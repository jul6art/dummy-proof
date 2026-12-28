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
import { onTestFinished } from 'vitest';

/** A box that asks for a file every project of the tests has. */
export const box = (id: string, expects: Expected = { type: 'file', path: 'ready.md' }): BoxTemplate => ({
  id,
  label: { en: `The box ${id}`, fr: `La case ${id}` },
  expects,
});

/** How a program that is killed ends, with its code and its signal: Windows has none. */
export const killed: unknown[] = process.platform === 'win32' ? [1, null] : [null, 'SIGKILL'];

export async function folder(): Promise<string> {
  const path = await realpath(await mkdtemp(join(tmpdir(), 'engine-')));
  onTestFinished(() => rm(path, { recursive: true, force: true, maxRetries: 10 }));
  return path;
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
