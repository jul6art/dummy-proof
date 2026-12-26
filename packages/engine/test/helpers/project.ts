import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type BoxTemplate,
  createProject,
  type Documents,
  type Place,
  type Project,
  type Proof,
  type ProofType,
} from '@dummy-proof/engine';
import { onTestFinished } from 'vitest';

export const box = (id: string, type: ProofType = 'file'): BoxTemplate => ({
  id,
  label: { en: `The box ${id}`, fr: `La case ${id}` },
  expects: { type },
});

export const proofOf = (place: Place, id: string, type: ProofType = 'file'): Proof => ({
  place,
  box: id,
  type,
  at: '2026-01-05T10:00:00.000Z',
  passed: true,
});

export async function folder(): Promise<string> {
  const path = await realpath(await mkdtemp(join(tmpdir(), 'engine-')));
  onTestFinished(() => rm(path, { recursive: true, force: true }));
  return path;
}

/** A project at the kickoff, whose gate has two boxes unless it is told otherwise. */
export async function start(
  documents: Documents = 'repository',
  checklist: BoxTemplate[] = [box('one'), box('two')],
): Promise<Project> {
  return createProject(await folder(), { documents, checklist });
}

export const file = (project: Project, path: string): string => join(project.root, '.dummy-proof', path);
export const text = (project: Project, path: string): Promise<string> =>
  readFile(file(project, path), 'utf8');
export const put = (project: Project, path: string, content: string): Promise<void> =>
  writeFile(file(project, path), content);
