import { realpathSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { type ModelChoice, type ModelsChosen, modelsIn } from '@dummy-proof/engine';
import type { NamedChoice } from './api.ts';
import { readJson, writeJson } from './files.ts';

/** Accepts exactly that: the interface is not a trusted source, and some of it goes on the command line of the agent. */
export function checkModels(value: unknown): ModelsChosen {
  const chosen = modelsIn(value);
  if (!isDeepStrictEqual(chosen, value)) throw new Error('Not models');
  return chosen;
}

/**
 * Whether an agent that runs would have something else if it started now. What it was given is not asked for again, even
 * when it took another one: the account of the person may not have it. What it says that it has, it has.
 */
export function isOther(asked: ModelChoice, given: NamedChoice | undefined, said: NamedChoice = {}): boolean {
  if (!given) return false;
  const { model, effort } = asked;
  const hasModel = !model || model === given.model || said.model?.toLowerCase().includes(model);
  return !hasModel || !(!effort || effort === given.effort || effort === said.effort);
}

/** The folder as the plugin names it. One that is gone keeps its name. */
function rootOf(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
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
