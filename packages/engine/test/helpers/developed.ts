import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  type BoxTemplate,
  noteStrays,
  type Project,
  prove,
  readState,
  recordsOf,
  setBreakdown,
  startBatch,
} from '@dummy-proof/engine';
import { acceptRecords, fillIdentity, goOn } from '@dummy-proof/engine/person';
import { expect } from 'vitest';
import { box, put, text } from './project.ts';
import { agreeTo, git, node, repository } from './repository.ts';

export const specs = `# Clinic

## The day

A day is a date.

### Its hours

From 8 to 18.

## Booking

One person, one slot.
`;
export const change = 'docs/adr/0009-time-zones.md';
export const four = ['base', 'slots', 'booking', 'notes'] as const;
export const needs = { base: [], slots: ['base'], booking: ['slots'], notes: ['base'] };
export const recordOf = (id: string) => `docs/adr/000${four.indexOf(id as 'base') + 1}-${id}.md`;

/** A test is green once the code of its batch holds the word that its file asks for. */
export const runner = `
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
const at = 'tests/acceptance/';
const cases = readdirSync(at, { recursive: true }).filter((one) => one.endsWith('.js')).map((name) => {
  const code = 'src/' + name.split(/[\\\\/]/)[0] + '.js';
  const isGreen = existsSync(code) && readFileSync(code, 'utf8').includes(readFileSync(at + name, 'utf8').trim());
  return '<testcase name="works" classname="' + at + name + '">' + (isGreen ? '' : '<failure/>') + '</testcase>';
});
writeFileSync('report.xml', '<testsuite name="all">' + cases.join('') + '</testsuite>');
process.exitCode = cases.some((one) => one.includes('failure')) ? 1 : 0;
`;
export const boxes: BoxTemplate[] = [
  box('red', { type: 'acceptance', holds: 'red' }),
  box('green', { type: 'acceptance', holds: 'green' }),
  box('suite', { type: 'tests', atLeast: 'last-batch' }),
  box('commit', { type: 'commit' }),
];
const stage4: BoxTemplate[] = [box('batches', { type: 'breakdown', holds: 'done' })];
export const next = async () => boxes;

export async function write(project: Project, path: string, words: string): Promise<void> {
  await mkdir(dirname(join(project.root, path)), { recursive: true });
  await writeFile(join(project.root, path), words);
}
export const read = (project: Project, path: string): Promise<string | undefined> =>
  readFile(join(project.root, path), 'utf8').catch(() => undefined);

export const at = async (project: Project, stage: number) =>
  put(project, 'state.json', (await text(project, 'state.json')).replace(/"stage": \d/, `"stage": ${stage}`));
export const marks = async (project: Project, ...paths: string[]) =>
  Object.fromEntries(
    (await recordsOf(project))
      .filter(({ path }) => paths.includes(path))
      .map(({ path, print }) => [path, print]),
  );

/** A project at its development, whose four records are accepted, and with these batches done. */
export async function developed(...done: string[]): Promise<Project> {
  const project = await repository({ ready: { type: 'file', path: 'ready.md' } });
  const testCommand = [node, 'run-tests.mjs'];
  await write(project, 'run-tests.mjs', runner);
  await write(project, 'docs/specs.md', specs);
  await fillIdentity(project, {
    acceptance: 'tests/acceptance/{batch}/',
    testCommand,
    testReport: 'report.xml',
  });
  await agreeTo(project, testCommand);
  for (const id of four) {
    await write(
      project,
      recordOf(id),
      `# The batch ${id}\n\n- **Status**: Proposed\n\n## Decision\n\nIt has ${id}.\n`,
    );
    await write(project, `tests/acceptance/${id}/works.js`, id);
  }
  await at(project, 3);
  await setBreakdown(
    project,
    four.map((id, i) => ({ id, record: recordOf(id), needs: needs[id], isFoundation: i === 0 })),
  );
  await put(project, 'stages/3.yaml', (await text(project, 'stages/0.yaml')).replace('stage: 0', 'stage: 3'));
  await acceptRecords(project, await marks(project, ...four.map(recordOf)));
  await at(project, 4);
  const checklist = (await text(project, 'stages/0.yaml')).replace('stage: 0', 'stage: 4');
  const [head = ''] = checklist.split('boxes:');
  await put(project, 'stages/4.yaml', `${head}boxes:\n${stage4.map(listed).join('')}`);
  git(project, 'add', '-A');
  git(project, 'commit', '-qm', 'The breakdown');
  await noteStrays(project);
  for (const id of done) {
    await startBatch(project, id, boxes);
    await made(project, id);
  }
  return project;
}
const listed = ({ id, label, expects }: BoxTemplate) =>
  `  - id: ${id}\n    label: ${JSON.stringify(label)}\n    expects: ${JSON.stringify(expects)}\n    status: empty\n`;

/** What the agent does in a batch: its tests red, its code, its commit. */
export async function made(project: Project, id: string, code = id): Promise<void> {
  const place = { batch: id };
  const passes = async (one: string) => {
    const { passed, reason } = await prove(project, place, one);
    expect({ one, passed, reason }).toEqual({ one, passed: true });
  };
  await passes('red');
  await write(project, `src/${id}.js`, `${code}\n`);
  await passes('green');
  await passes('suite');
  git(project, 'add', '-A');
  git(project, 'commit', '-qm', `feat: the batch ${id}`);
  await passes('commit');
  expect(await goOn(project, next)).toMatchObject({ finished: id });
}

/** A record that changes a decision: what is not said here changes nothing. */
export const said = (lines: Record<string, string> = {}, body = 'A day has a time zone.') => {
  const all = {
    Supersedes: 'nothing',
    Reopens: 'nothing',
    Adds: 'nothing',
    Drops: 'nothing',
    Specs: 'nothing',
  };
  const head = Object.entries({ ...all, ...lines }).map(([name, value]) => `- **${name}**: ${value}\n`);
  return `# ADR-0009 — A day has a time zone\n\n- **Status**: Proposed\n${head.join('')}\n## Decision\n\n${body}\n`;
};
export const accept = async (project: Project, ...paths: string[]) =>
  acceptRecords(project, await marks(project, change, ...paths));
export const statusOf = async (project: Project) =>
  Object.fromEntries((await readState(project)).batches.map(({ id, status }) => [id, status]));
export const recordAt = async (project: Project, path: string) =>
  (await recordsOf(project)).find((one) => one.path === path);
