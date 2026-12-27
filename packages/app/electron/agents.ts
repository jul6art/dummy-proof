import { createHash } from 'node:crypto';
import { type Adapter, claudeCode, codex, type Files } from './adapters.ts';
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

const printOf = (text: string) => createHash('sha256').update(text).digest('hex');

/** Which agent works on each project, as the person chose when they started it, and what they said they approved in each. */
export class Agents {
  private readonly file: string;
  private readonly chosen: Map<string, AgentId>;
  private readonly approved: Map<AgentId, string>;
  /** The projects whose agent was started with nothing to do, until the person has approved what holds it. */
  readonly waiting = new Set<string>();

  constructor(file: string) {
    this.file = file;
    const { projects, approved } = Object(readJson(file)) as Record<string, unknown>;
    this.chosen = new Map(
      Object.entries(Object(projects)).filter((one): one is [string, AgentId] => isAgent(one[1])),
    );
    const prints = Object.entries(Object(approved));
    this.approved = new Map(
      prints.filter((one): one is [AgentId, string] => isAgent(one[0]) && typeof one[1] === 'string'),
    );
  }

  of(path: string): AgentId {
    return this.chosen.get(rootOf(path)) ?? 'claude-code';
  }

  /** Once: a project does not change its agent in the middle of what it does. */
  choose(path: string, agent: AgentId): void {
    const root = rootOf(path);
    if (this.chosen.has(root)) return;
    this.chosen.set(root, agent);
    this.write();
  }

  /** The project is off the list. */
  forget(path: string): void {
    if (this.chosen.delete(rootOf(path))) this.write();
  }

  /** Whether the person still has something to approve in this agent before it can be held. */
  isToApprove(agent: AgentId, files: Pick<Files, 'plugin'>): boolean {
    const text = adapters[agent].toApprove?.(files);
    return text !== undefined && this.approved.get(agent) !== printOf(text);
  }

  /** Their word that they did it there, or the end of it: nothing was heard of what they had to approve. */
  approve(agent: AgentId, files: Pick<Files, 'plugin'>, isApproved = true): void {
    const text = adapters[agent].toApprove?.(files);
    if (isApproved && text !== undefined) this.approved.set(agent, printOf(text));
    else this.approved.delete(agent);
    this.write();
  }

  private write(): void {
    const [projects, approved] = [this.chosen, this.approved].map((all) => Object.fromEntries(all));
    writeJson(this.file, { projects, approved });
  }
}
