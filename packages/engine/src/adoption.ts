// A project that had code before this product was there. The person takes it on: no stage is skipped, each one is filled
// from what is there, and what was there before is never said to be proven.

import { readFile } from 'node:fs/promises';
import { EngineError } from './errors.ts';
import { inside } from './files.ts';
import { git } from './git.ts';
import { isLicense, type License, licenseNamed } from './licenses.ts';
import type { Project } from './project.ts';
import { personFile, saidIn, say } from './signed.ts';

/** What was there when the person took the project on. */
export interface Adoption {
  at: string;
  /** The last commit of before. */
  commit: string;
  /** How many files of code it had. */
  files: number;
}

/** What a new repository can have before it has any code: its documents, its license, and the settings of the tools. */
const isOfNew = (name: string): boolean =>
  /^(\.[^/]+(\/.*)?|docs\/.*|[^/]*\.(md|markdown|rst|adoc|txt))$/i.test(name) || isLicense(name);

const namesAt = async (root: string, commit: string): Promise<string[] | undefined> =>
  (await git(root, 'ls-tree', '-r', '-z', '--name-only', commit))?.split('\0').filter(Boolean);

/** The files of code that a folder has in its last commit, or nothing when there is none. */
export async function codeIn(root: string): Promise<{ commit: string; files: string[] } | undefined> {
  const commit = (await git(root, 'rev-parse', '-q', '--verify', 'HEAD'))?.trim();
  if (!commit) return undefined;
  const files = (await namesAt(root, commit))?.filter((name) => !isOfNew(name)) ?? [];
  return files.length > 0 ? { commit, files } : undefined;
}

/**
 * Keeps that the person took on the code that is there. `enter`: as it is, to work in it at once, and nobody leads it through
 * the first stages.
 */
export async function keepAdoption(root: string, act: 'adopt' | 'enter' = 'adopt'): Promise<void> {
  const code = await codeIn(root);
  if (!code) throw new EngineError('unknown', 'There is no code in a commit here: nothing to take on');
  await say(root, personFile, {
    at: new Date().toISOString(),
    by: 'the person',
    act,
    commit: code.commit,
    files: code.files.length,
  });
}

/** Nothing for a project that started from an idea. */
export async function adoptionOf({ root }: Pick<Project, 'root'>): Promise<Adoption | undefined> {
  const said = (await saidIn(root)).find(({ act }) => act === 'adopt' || act === 'enter');
  if (!said) return undefined;
  return { at: String(said.at), commit: String(said.commit), files: Number(said.files) };
}

/**
 * Whether a file was there when the project was taken on, whatever it is: its settings and what it installs say what the code
 * does too. What git leaves out says nothing of it. When the commit is gone, nobody knows, and everything was there.
 */
export async function isOfBefore(root: string): Promise<(name: string) => boolean> {
  const adoption = await adoptionOf({ root });
  if (!adoption) return () => false;
  const names = await namesAt(root, adoption.commit);
  const all = names && new Set(names);
  return (name) => !/(^|\/)\.git(ignore|attributes)$/.test(name) && (all?.has(name) ?? true);
}

/** The license that a project has already, by its text. `own`: a text that is not one of the known ones. */
export async function licenseThere(root: string): Promise<License | undefined> {
  const names = (await git(root, 'ls-tree', '-z', '--name-only', 'HEAD'))?.split('\0') ?? [];
  const name = names.find(isLicense);
  if (!name) return undefined;
  const text = await readFile(await inside(root, name), 'utf8').catch(() => undefined);
  return text === undefined ? undefined : licenseNamed(text);
}

/**
 * How many files of code from before have not changed since, that is what no gate has seen written. Nothing when the commit
 * is not there any more: nobody knows.
 */
export async function untouchedSince(root: string, { commit }: Adoption): Promise<number | undefined> {
  const [names, changed] = [
    await namesAt(root, commit),
    await git(root, 'diff', '--relative', '--no-renames', '--name-only', '-z', commit, '--', '.'),
  ];
  if (!names || changed === undefined) return undefined;
  const since = new Set(changed.split('\0'));
  return names.filter((name) => !isOfNew(name) && !since.has(name)).length;
}
