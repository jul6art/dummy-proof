import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type BoxTemplate, type Expected, gateOf, type Project, prove, signList } from '@dummy-proof/engine';
import { expect } from 'vitest';
import { box, folder, start } from './project.ts';

export const node: string = process.execPath;
export const script = (code: string, ...args: string[]): string[] => [node, '-e', code, ...args];

/** A runner that writes a report of so many tests: how many fail, break, are skipped, and how it ends. */
export const tests = (counts: number[], more: object = {}): Expected => ({
  type: 'tests',
  command: [node, 'runner.mjs', 'report.xml', ...counts.map(String)],
  report: 'report.xml',
  ...more,
});

/** Git, in the folder of a project. Named by `-C`: without one, git refuses, and never works in this repository instead. */
export const git = (project: Project, ...args: string[]): string =>
  execFileSync('git', ['-C', project.root, ...args], { encoding: 'utf8' });

/** What reads the commands of an agent. On Windows, the one that comes with git: it is on no path. */
export const shell: string = process.platform === 'win32' ? 'C:\\Program Files\\Git\\bin\\sh.exe' : '/bin/sh';

let written = 0;
/** Has the person agree to all that a project would have run, the way the app keeps it. */
export async function agreeTo(project: Project, ...commands: string[][]): Promise<Project> {
  const agreements = project.agreements ?? join(await folder(), 'agreements.json');
  const list = { n: ++written, projects: { [project.root]: { commands } } };
  await writeFile(agreements, JSON.stringify(signList(list, 'agreements')));
  return { ...project, agreements };
}

/** The person is asked again once the app has a key: they say yes to the same commands. */
export async function agreeAgain(project: Project): Promise<void> {
  const { projects } = JSON.parse(await readFile(project.agreements ?? '', 'utf8'));
  await agreeTo(project, ...projects[project.root].commands);
}

/** A project in a repository, with some code, and one box by expectation. The person agreed to what they have run. */
export async function repository(
  expected: Record<string, Expected>,
  documents: Project['documents'] = 'repository',
): Promise<Project> {
  const project = await start(
    documents,
    Object.entries(expected).map(([id, one]): BoxTemplate => box(id, one)),
  );
  git(project, 'init', '-q');
  // Not what the person of this machine leaves out of all their repositories.
  git(project, 'config', 'core.excludesFile', '/dev/null');
  // Git tidies a repository after a commit, on its own time: its files would move while a test compares them.
  git(project, 'config', 'maintenance.auto', 'false');
  // On Windows, git changes the ends of lines unless it is told otherwise: the tests that are about it say so.
  git(project, 'config', 'core.autocrlf', 'false');
  await copyFile(fileURLToPath(new URL('./runner.mjs', import.meta.url)), join(project.root, 'runner.mjs'));
  await mkdir(join(project.root, 'code'));
  await writeFile(join(project.root, 'code/a.ts'), 'export {};\n');
  await writeFile(join(project.root, '.gitignore'), 'report.xml\nout/\n');
  const commands = Object.values(expected).flatMap((one) =>
    'command' in one && one.command ? [one.command] : [],
  );
  return agreeTo(project, ...commands);
}

/** What the engine says of one expectation. */
export async function reasonFor(expected: Expected): Promise<string | undefined> {
  const project = await repository({ it: expected });
  const { reason, passed } = await prove(project, { stage: 0 }, 'it');
  const [seen] = (await gateOf(project, { stage: 0 })).boxes;
  expect(passed).toBe(!reason);
  expect(seen?.status).toBe(reason ? 'empty' : 'ticked');
  // The box says why, as long as nothing better is known.
  expect(seen?.last?.reason).toBe(reason);
  return reason;
}
