import { type SpawnSyncReturns, spawnSync } from 'node:child_process';
import { appendFile, copyFile, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type BoxTemplate, createProject, type Expected, type Project } from '@dummy-proof/engine';
import { onTestFinished } from 'vitest';

const root = fileURLToPath(new URL('../../../', import.meta.url));
/** The plugin, as the agent of this system is given it. */
export const pluginFolder: string = join(
  root,
  process.platform === 'win32' ? 'packages/plugin/dist/windows' : 'packages/plugin',
);
export const core: string = join(root, 'packages/pack-core');
const agent = join(root, 'e2e/fake-agent/agent.ts');

export const node: string = process.execPath;

export const box = (
  id: string,
  expects: Expected = { type: 'file', path: `docs/${id}.md` },
): BoxTemplate => ({
  id,
  label: { en: `The box ${id}`, fr: `La case ${id}` },
  expects,
});

export async function folder(): Promise<string> {
  const path = await realpath(await mkdtemp(join(tmpdir(), 'plugin-')));
  onTestFinished(() => rm(path, { recursive: true, force: true, maxRetries: 10 }));
  return path;
}

/** A project at the kickoff, whose gate has two boxes unless it is told otherwise. */
export async function start(...boxes: BoxTemplate[]): Promise<Project> {
  const checklist = boxes.length > 0 ? boxes : [box('brief'), box('sheet')];
  return createProject(await folder(), { documents: 'repository', checklist });
}

/** Takes the project to a stage, as if the person had signed the ones before. */
export async function goTo(project: Project, stage: number): Promise<void> {
  const file = (name: string) => join(project.root, '.dummy-proof', name);
  await copyFile(file('stages/0.yaml'), file(`stages/${stage}.yaml`));
  const state = JSON.parse(await readFile(file('state.json'), 'utf8'));
  await writeFile(file('state.json'), JSON.stringify({ ...state, stage }));
}

/** Has the person agree to what a project would have run, and tells the plugin where, the way the app does. */
export async function agreeTo({ root }: Project, ...commands: string[][]): Promise<Record<string, string>> {
  const file = join(await folder(), 'agreements.json');
  await writeFile(file, JSON.stringify({ n: 1, projects: { [root]: { commands } } }));
  return { DUMMY_PROOF_AGREEMENTS: file };
}

/** Has the person open folders to the agent, the way the app does. */
export async function openTo(project: Project, ...paths: string[]): Promise<Record<string, string>> {
  const file = join(await folder(), 'agreements.json');
  await writeFile(file, JSON.stringify({ n: 1, projects: { [project.root]: { reads: paths } } }));
  const sheet = join(project.root, '.dummy-proof/project.yaml');
  const lines = paths.map((path) => `  - path: ${relative(project.root, path)}\n    as: model\n`);
  await appendFile(sheet, `reads:\n${lines.join('')}`);
  return { DUMMY_PROOF_AGREEMENTS: file };
}

export const write = async (project: Project, path: string, content = 'Written\n'): Promise<void> => {
  await mkdir(join(project.root, path, '..'), { recursive: true });
  await writeFile(join(project.root, path), content);
};

/** Has the fake agent, started by hand, do these things one after the other in a folder. One line for each. */
export async function play(
  where: string,
  steps: object[],
  {
    plugin = pluginFolder,
    env = {},
    settings,
  }: { plugin?: string; env?: Record<string, string>; settings?: string } = {},
): Promise<string[]> {
  const scenario = join(await folder(), 'scenario.json');
  const between = '\u001e';
  await writeFile(scenario, JSON.stringify(steps.flatMap((step) => [step, { say: between }])));
  const { DUMMY_PROOF_RUNTIME: _, DUMMY_PROOF_AGREEMENTS: __, ...own } = process.env;
  const line = [
    agent,
    '--plugin-dir',
    plugin,
    ...(settings ? ['--settings', settings, '--session-id', 's-1'] : []),
  ];
  const run = (tries = 1): SpawnSyncReturns<string> => {
    const done = spawnSync(node, line, {
      cwd: where,
      encoding: 'utf8',
      env: { ...own, ...env, DUMMY_PROOF_FAKE_AGENT_SCENARIO: scenario },
      // Each hook starts a program: minutes, on a small computer that does something else.
      timeout: 120_000,
    });
    // Windows with too much to do did not start it: nothing of it has run.
    return done.status === 0xc0000142 && tries < 5 ? run(tries + 1) : done;
  };
  const result = run();
  const { status, signal, stderr, error } = result;
  if (status !== 0) throw new Error(`The agent failed: ${error?.message ?? signal ?? status} ${stderr}`);
  if (result.stderr) console.error(result.stderr);
  return result.stdout
    .split(`${between}\n`)
    .slice(0, -1)
    .map((said) => said.trimEnd());
}

/** What a tool of the server answered. */
export const read = (said = ''): { isError: boolean; value: Record<string, unknown> } => {
  const { isError = false, content } = JSON.parse(said);
  return { isError, value: JSON.parse(content[0].text) };
};
