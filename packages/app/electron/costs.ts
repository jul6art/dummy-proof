import { costsIn, depths, proposalsToAsk } from '@dummy-proof/engine';
import type { CostSettings } from './api.ts';
import { readJson } from './files.ts';

/** More than any command, and less than a script. */
const longest = 2_000;
const isLine = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= longest && !value.includes('\0');

/** Reads what it can of the file: a damaged one keeps nothing from starting. */
export function readCosts(file: string): CostSettings {
  const saved = readJson(file);
  const { statusLine } = Object(saved) as Record<string, unknown>;
  return { ...costsIn(saved), statusLine: isLine(statusLine) ? statusLine : '' };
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
