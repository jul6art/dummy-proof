import { type Adapter, claudeCode, codex } from './adapters.ts';
import type { AgentId } from './api.ts';
import { readJson, rootOf, writeJson } from './files.ts';

/** The agents that the app knows, from the one that a project has when nobody chose. */
export const adapters: Readonly<Record<AgentId, Adapter>> = { 'claude-code': claudeCode, codex };

const isAgent = (value: unknown): value is AgentId =>
  typeof value === 'string' && Object.hasOwn(adapters, value);

/**
 * The ones that a project can be started with: the ones whose contract was played with the real one. `named`: the ones that who
 * works on the app wants to see too, before it was.
 */
export const offered = (named = ''): AgentId[] =>
  (Object.keys(adapters) as AgentId[]).filter((id) => adapters[id].isProven || named.split(',').includes(id));

/** Accepts exactly one of them: the interface is not a trusted source. */
export function checkAgent(value: unknown, among: readonly AgentId[]): AgentId {
  if (!isAgent(value) || !among.includes(value)) throw new Error('Not an agent');
  return value;
}

/** Which agent works on each project, as the person chose when they started it. */
export class Agents {
  private readonly file: string;
  private readonly chosen: Map<string, AgentId>;

  constructor(file: string) {
    this.file = file;
    const saved = Object.entries(Object(readJson(file)) as Record<string, unknown>);
    this.chosen = new Map(saved.filter((one): one is [string, AgentId] => isAgent(one[1])));
  }

  of(path: string): AgentId {
    return this.chosen.get(rootOf(path)) ?? 'claude-code';
  }

  /** Once: a project does not change its agent in the middle of what it does. */
  choose(path: string, agent: AgentId): void {
    const root = rootOf(path);
    if (this.chosen.has(root)) return;
    writeJson(this.file, Object.fromEntries(new Map(this.chosen).set(root, agent)));
    this.chosen.set(root, agent);
  }

  /** The project is off the list. */
  forget(path: string): void {
    if (this.chosen.delete(rootOf(path))) writeJson(this.file, Object.fromEntries(this.chosen));
  }
}
