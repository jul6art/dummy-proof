import { createHash } from 'node:crypto';
import { type Adapter, claudeCode, codex, type Files } from './adapters.ts';
import type { AgentName } from './api.ts';
import { rootOf } from './files.ts';
import { OwnFile } from './own-file.ts';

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

interface Said {
  projects: Record<string, AgentName>;
  approved: Partial<Record<AgentName, string>>;
}

/** What they said they approved is believed when the app wrote it: an agent that nothing holds would start with it. */
function saidIn(said: unknown, isOurs: boolean): Said {
  const { projects, approved } = Object(said) as Record<string, unknown>;
  const prints = isOurs ? Object.entries(Object(approved)) : [];
  return {
    projects: Object.fromEntries(
      Object.entries(Object(projects)).filter((one): one is [string, AgentName] => isAgent(one[1])),
    ),
    approved: Object.fromEntries(
      prints.filter((one): one is [AgentName, string] => isAgent(one[0]) && typeof one[1] === 'string'),
    ),
  };
}

/** Which agent works on each project, as the person chose when they started it, and what they said they approved in each. */
export class Agents extends OwnFile<Said> {
  private readonly among: () => readonly AgentName[];
  /** The projects whose agent was started with nothing to do, until the person has approved what holds it. */
  readonly waiting = new Set<string>();

  /** `among`: the ones that a project can be started with. No other one is, whatever is written. */
  constructor(file: string, among: () => readonly AgentName[] = offered) {
    super(file, 'agents', saidIn);
    this.among = among;
  }

  private chosenFor(path: string): AgentName | undefined {
    const { projects } = this.get();
    const root = rootOf(path);
    return Object.hasOwn(projects, root) ? projects[root] : undefined;
  }

  of(path: string): AgentName {
    const chosen = this.chosenFor(path);
    return chosen && this.among().includes(chosen) ? chosen : 'claude-code';
  }

  /** Once: a project does not change its agent in the middle of what it does. */
  choose(path: string, agent: AgentName): void {
    if (this.chosenFor(path)) return;
    const { projects, approved } = this.get();
    this.set({ projects: { ...projects, [rootOf(path)]: agent }, approved });
  }

  /** The project is off the list. */
  forget(path: string): void {
    if (!this.chosenFor(path)) return;
    const { projects, approved } = this.get();
    const { [rootOf(path)]: _, ...others } = projects;
    this.set({ projects: others, approved });
  }

  /** Whether the person still has something to approve in this agent before it can be held. */
  isToApprove(agent: AgentName, files: Pick<Files, 'plugin'>): boolean {
    const text = adapters[agent].toApprove?.(files);
    return text !== undefined && this.get().approved[agent] !== printOf(text);
  }

  /** Their word that they did it there, or the end of it: nothing was heard of what they had to approve. */
  approve(agent: AgentName, files: Pick<Files, 'plugin'>, isApproved = true): void {
    const text = adapters[agent].toApprove?.(files);
    const { projects, approved } = this.get();
    const { [agent]: _, ...others } = approved;
    const print = isApproved && text !== undefined ? { [agent]: printOf(text) } : {};
    this.set({ projects, approved: { ...others, ...print } });
  }
}
