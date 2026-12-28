import { costsIn, depths, proposalsToAsk } from '@dummy-proof/engine';
import type { CostSettings } from './api.ts';
import { readJson } from './files.ts';
import { OwnFile } from './own-file.ts';

/** More than any command, and less than a script. */
const longest = 2_000;
const isLine = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= longest && !value.includes('\0');

/**
 * What the person lets the agent use. It is read as it can be: a damaged file keeps nothing from starting. Their status line
 * is a command, and runs when the app wrote it only. The rest starts nothing, whoever wrote it.
 */
export class OwnCosts extends OwnFile<CostSettings> {
  constructor(file: string) {
    super(file, 'costs', (said, isOurs) => {
      const { statusLine } = Object(said) as Record<string, unknown>;
      return { ...costsIn(said), statusLine: isOurs && isLine(statusLine) ? statusLine : '' };
    });
    // Without a command in it, the person has nothing to say again.
    if (!Object(readJson(file)).statusLine) this.isStrange = false;
  }
}

/** Accepts exactly that: the interface is not a trusted source. */
export function checkCosts(value: unknown): CostSettings {
  const { proposals, depth, hasDrafters, statusLine, ...others } = Object(value) as Record<string, unknown>;
  const isRight =
    Object.keys(others).length === 0 &&
    proposalsToAsk.some((one) => one === proposals) &&
    depths.some((one) => one === depth) &&
    typeof hasDrafters === 'boolean' &&
    isLine(statusLine);
  if (!isRight) throw new Error('Not costs');
  return { proposals, depth, hasDrafters, statusLine: statusLine.trim() } as CostSettings;
}
