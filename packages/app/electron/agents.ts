import { createHash } from 'node:crypto';
import { type Adapter, claudeCode, codex, type Files } from './adapters.ts';
import type { AgentName } from './api.ts';
import { readJson, rootOf, writeJson } from './files.ts';

/** The agents that the app knows, from the one that a project has when nobody chose. */
export const adapters: Readonly<Record<AgentName, Adapter>> = { 'claude-code': claudeCode, codex };

const isAgent = (value: unknown): value is AgentName =>
  typeof value === 'string' && Object.hasOwn(adapters, value);

/**
 * The ones that a project can be started with: the ones whose contract was played with the real one. `named`: the ones that who
 * works on the app wants to see too, before it was.
 */
export const offered = (named = ''): AgentName[] =>
  (Object.keys(adapters) as AgentName[]).filter(
    (id) => adapters[id].isProven || named.split(',').includes(id),
  );

/** Accepts exactly one of them: the interface is not a trusted source. */
export function checkAgent(value: unknown, among: readonly AgentName[]): AgentName {
  if (!isAgent(value) || !among.includes(value)) throw new Error('Not an agent');
  return value;
}

const printOf = (text: string) => createHash('sha256').update(text).digest('hex');

/** Which agent works on each project, as the person chose when they started it, and what they said they approved in each. */
export class Agents {
  private readonly file: string;
  private readonly chosen: Map<string, AgentName>;
  private readonly approved: Map<AgentName, string>;
  /** The projects whose agent was started with nothing to do, until the person has approved what holds it. */
  readonly waiting = new Set<string>();

  constructor(file: string) {
    this.file = file;
    const { projects, approved } = Object(readJson(file)) as Record<string, unknown>;
    this.chosen = new Map(
      Object.entries(Object(projects)).filter((one): one is [string, AgentName] => isAgent(one[1])),
    );
    const prints = Object.entries(Object(approved));
    this.approved = new Map(
      prints.filter((one): one is [AgentName, string] => isAgent(one[0]) && typeof one[1] === 'string'),
    );
  }

  of(path: string): AgentName {
    return this.chosen.get(rootOf(path)) ?? 'claude-code';
  }

  /** Once: a project does not change its agent in the middle of what it does. */
  choose(path: string, agent: AgentName): void {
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
  isToApprove(agent: AgentName, files: Pick<Files, 'plugin'>): boolean {
    const text = adapters[agent].toApprove?.(files);
    return text !== undefined && this.approved.get(agent) !== printOf(text);
  }

  /** Their word that they did it there, or the end of it: nothing was heard of what they had to approve. */
  approve(agent: AgentName, files: Pick<Files, 'plugin'>, isApproved = true): void {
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
