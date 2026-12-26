import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type BoxTemplate, type Expected, gateOf, type Project, prove } from '@dummy-proof/engine';
import { expect } from 'vitest';
import { box, start } from './project.ts';

export const node: string = process.execPath;
export const script = (code: string, ...args: string[]): string[] => [node, '-e', code, ...args];

/** A runner that writes a report of so many tests: how many fail, break, are skipped, and how it ends. */
export const tests = (counts: number[], more: object = {}): Expected => ({
  type: 'tests',
  command: [node, 'runner.mjs', 'report.xml', ...counts.map(String)],
  report: 'report.xml',
  ...more,
});

export const git = (project: Project, ...args: string[]): string =>
  execFileSync('git', args, { cwd: project.root, encoding: 'utf8' });

/** A project in a repository, with some code, and one box by expectation. */
export async function repository(expected: Record<string, Expected>): Promise<Project> {
  const project = await start(
    'repository',
    Object.entries(expected).map(([id, one]): BoxTemplate => box(id, one)),
  );
  git(project, 'init', '-q');
  await copyFile(fileURLToPath(new URL('./runner.mjs', import.meta.url)), join(project.root, 'runner.mjs'));
  await mkdir(join(project.root, 'code'));
  await writeFile(join(project.root, 'code/a.ts'), 'export {};\n');
  await writeFile(join(project.root, '.gitignore'), 'report.xml\nout/\n');
  return project;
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
