import { isDeepStrictEqual } from 'node:util';
import {
  type AgentName,
  effortsOf,
  type ModelChoice,
  type ModelsChosen,
  modelsIn,
  modelsOf,
} from '@dummy-proof/engine';
import type { NamedChoice } from './api.ts';
import { readJson, rootOf, writeJson } from './files.ts';

/**
 * Accepts exactly that, by the names that the agent of the project has: the interface is not a trusted source, and some of
 * it goes on the command line of the agent, or is told to it.
 */
export function checkModels(value: unknown, agent: AgentName): ModelsChosen {
  const chosen = modelsIn(value);
  const all = [chosen.session, ...Object.values(chosen.stages), ...Object.values(chosen.roles)];
  const isIts = ({ model, effort }: ModelChoice = {}) =>
    (!model || modelsOf[agent].includes(model)) && (!effort || effortsOf[agent].includes(effort));
  if (!isDeepStrictEqual(chosen, value) || !all.every(isIts)) throw new Error('Not models');
  return chosen;
}

/**
 * Whether an agent that runs would have something else if it started now. What it was given is not asked for again, even
 * when it took another one: the account of the person may not have it. What it says that it has, it has.
 */
export function isOther(asked: NamedChoice, given: NamedChoice | undefined, said: NamedChoice = {}): boolean {
  if (!given) return false;
  const { model, effort } = asked;
  const hasModel = !model || model === given.model || said.model?.toLowerCase().includes(model);
  return !hasModel || !(!effort || effort === given.effort || effort === said.effort);
}

/** What the person chose for the agent of each project. The plugin reads the file, and never writes in it. */
export class Models {
  private readonly file: string;
  private readonly chosen: Map<string, ModelsChosen>;

  constructor(file: string) {
    this.file = file;
    const saved = Object.entries(Object(readJson(file)) as Record<string, unknown>);
    this.chosen = new Map(saved.map(([root, one]) => [root, modelsIn(one)]));
  }

  of(path: string): ModelsChosen {
    return this.chosen.get(rootOf(path)) ?? modelsIn(undefined);
  }

  save(path: string, chosen: ModelsChosen): void {
    const after = new Map(this.chosen).set(rootOf(path), chosen);
    writeJson(this.file, Object.fromEntries(after));
    this.chosen.set(rootOf(path), chosen);
  }

  /** The project is off the list. */
  forget(path: string): void {
    if (this.chosen.delete(rootOf(path))) this.write();
  }

  /** Puts the file back as the person left it, whatever was written there since. */
  write(): void {
    writeJson(this.file, Object.fromEntries(this.chosen));
  }
}
