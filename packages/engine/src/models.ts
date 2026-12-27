import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { type Document, parseDocument } from 'yaml';
import { fileOf, format } from './checklist.ts';
import { alone, read, write } from './files.ts';
import type { Project } from './project.ts';
import { placeAtWork, readState, stages } from './state.ts';

/** The agents, by the name of their program. The first one is the usual one. */
export type AgentName = 'claude-code' | 'codex';
export type ClaudeModel = 'fable' | 'opus' | 'sonnet' | 'haiku';
export type CodexModel = 'gpt-6.3-astra' | 'gpt-6.2-sol' | 'gpt-6.1-terra' | 'gpt-6-luna';
export type Model = ClaudeModel | CodexModel;
/** The models that the person can choose with each agent, by the names that it has for them. */
export const modelsOf: Readonly<Record<AgentName, readonly Model[]>> = {
  'claude-code': ['fable', 'opus', 'sonnet', 'haiku'],
  // After its documentation, read on 2026-12-27.
  codex: ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'],
};
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'ultra';
/** How much a model thinks before it answers, by the names that each agent has for it. */
export const effortsOf: Readonly<Record<AgentName, readonly Effort[]>> = {
  'claude-code': ['low', 'medium', 'high', 'xhigh', 'max'],
  // Some of its models know fewer of them, and take the nearest one.
  codex: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
};
/** What the plugin gives to an agent beside, when the work goes with sub-agents. */
export const roles: readonly ['quality', 'drafter', 'planner', 'builder', 'tester'] = [
  'quality',
  'drafter',
  'planner',
  'builder',
  'tester',
];
export type Role = (typeof roles)[number];

/** What is missing is not chosen: it stays what it would have been. */
export interface ModelChoice {
  model?: Model;
  effort?: Effort;
}

/**
 * What the person chose for the agent of a project, on this machine. Not in the project: a repository that is cloned
 * would choose what they spend. No gate has a box more or less for it.
 */
export interface ModelsChosen {
  session: ModelChoice;
  /** By the number of the stage. One that is not there works as the project does. */
  stages: Partial<Record<number, ModelChoice>>;
  /** A role that is not there works as the session does. */
  roles: Partial<Record<Role, ModelChoice>>;
}

/** The file of the app that keeps them, for each project, beside what the person agreed to. */
export const modelsFile = 'models.json';

function choiceIn(value: unknown): ModelChoice {
  const said = Object(value) as Record<string, unknown>;
  const model = Object.values(modelsOf)
    .flat()
    .find((one) => one === said.model);
  const effort = Object.values(effortsOf)
    .flat()
    .find((one) => one === said.effort);
  return { ...(model ? { model } : {}), ...(effort ? { effort } : {}) };
}

/** Reads what it can: what is not one of the choices is not chosen. */
export function modelsIn(value: unknown): ModelsChosen {
  const said = Object(value) as Record<string, unknown>;
  const each = (names: readonly (string | number)[], all: unknown) => {
    const chosen = names.map((name) => [name, choiceIn(Object(all)[name])] as const);
    return Object.fromEntries(chosen.filter(([, choice]) => Object.keys(choice).length > 0));
  };
  return {
    session: choiceIn(said.session),
    stages: each([...stages.keys()], said.stages),
    roles: each(roles, said.roles),
  };
}

/** What the session starts with at a stage. What that one does not say is the one of the project. */
export const choiceAt = ({ session, stages }: ModelsChosen, stage: number | undefined): ModelChoice => ({
  ...session,
  ...(stage === undefined ? {} : stages[stage]),
});

/** By hand there is no app, and no choice. */
export async function modelsAt(
  file: string | undefined,
  { root }: Pick<Project, 'root'>,
): Promise<ModelsChosen> {
  try {
    const all = Object(file && JSON.parse(await readFile(file, 'utf8'))) as Record<string, unknown>;
    return modelsIn(Object.hasOwn(all, root) ? all[root] : undefined);
  } catch {
    return modelsIn(undefined);
  }
}

/** The model and the effort that really worked, as the agent says them. */
export interface Ran {
  model: string;
  effort?: string;
}
/** Who worked on a batch: who leads it, and who reviews it. */
export type Worker = 'session' | 'quality';

const plain = (value: unknown): string | undefined =>
  typeof value === 'string' && /^[\w.:@/[\]-]{1,120}$/.test(value) ? value : undefined;

export function ranIn(value: unknown): Ran[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((one) => {
    const [model, effort] = [plain(Object(one).model), plain(Object(one).effort)];
    return model ? [{ model, ...(effort ? { effort } : {}) }] : [];
  });
}

export type OtherAgent = Exclude<AgentName, 'claude-code'>;
export const otherAgentIn = (value: unknown): OtherAgent | undefined =>
  value === 'codex' ? value : undefined;

/** Changes the file of the batch at work, when there is one that can be read. */
async function noteInBatch(project: Project, change: (document: Document) => boolean): Promise<void> {
  await alone(project.root, async () => {
    const place = placeAtWork(await readState(project));
    if (!('batch' in place)) return;
    const document = parseDocument((await read(project.root, fileOf(place))) ?? '');
    if (document.errors.length > 0 || !change(document)) return;
    await write(project.root, fileOf(place), document.toString(format));
  });
}

/** Says of the batch at work that another agent made it, and played each role itself. */
export const noteAgent = (project: Project, agent: OtherAgent): Promise<void> =>
  noteInBatch(project, (document) => {
    if (document.get('agent') === agent) return false;
    document.set('agent', agent);
    document.set('work', 'in-series');
    return true;
  });

/** Writes in the file of the batch at work what worked on it: it is known, later, who wrote it and who reviewed it. */
export async function noteModel(
  project: Project,
  who: Worker,
  { model, effort }: { model?: unknown; effort?: unknown },
): Promise<void> {
  const [ran] = ranIn([{ model, effort }]);
  if (!ran) return;
  await noteInBatch(project, (document) => {
    const { models: before } = Object(document.toJS()) as { models?: Partial<Record<Worker, unknown>> };
    const known = ranIn(before?.[who]);
    if (known.some((one) => isDeepStrictEqual(one, ran))) return false;
    document.setIn(['models', who], [...known, ran]);
    return true;
  });
}
