import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

/** How much a review reads. None of them takes its box out of the gate. */
export type Depth = (typeof depths)[number];
export const depths: readonly ['light', 'standard', 'deep'] = ['light', 'standard', 'deep'];

/** How many proposals the agent draws for each element. The gate asks for the first of these numbers, and never for less. */
export const proposalsToAsk: readonly number[] = [3, 4, 5];

/**
 * What the person lets the agent use of their plan, on this machine and for all their projects: a repository that is cloned
 * would come with its own. No gate has a box more or less for it.
 */
export interface Costs {
  proposals: number;
  depth: Depth;
  /** Whether an agent beside writes the long texts, when the work goes with sub-agents. */
  hasDrafters: boolean;
}

export const usualCosts: Costs = { proposals: 3, depth: 'standard', hasDrafters: true };

/** The file of the app that keeps them, beside what the person agreed to. */
export const costsFile = 'costs.json';
/** What it gives the agent when a session starts, in the same place. */
export const sessionFile = 'session.json';

/**
 * The mark of the status line of the person. A session is given it when it starts: a command of the agent can write in the
 * file, and the line that it would put there is not run.
 */
export const markOfLine = (line: string): string => createHash('sha256').update(line).digest('hex');

/** Reads what it can: what is missing, or is not one of the choices, is as usual. */
export function costsIn(value: unknown): Costs {
  const { proposals, depth, hasDrafters } = Object(value) as Record<string, unknown>;
  return {
    proposals: proposalsToAsk.find((one) => one === proposals) ?? usualCosts.proposals,
    depth: depths.find((one) => one === depth) ?? usualCosts.depth,
    hasDrafters: typeof hasDrafters === 'boolean' ? hasDrafters : usualCosts.hasDrafters,
  };
}

/** By hand there is no app, and no choice: all is as usual. */
export async function costsAt(file: string | undefined): Promise<Costs> {
  try {
    return costsIn(file && JSON.parse(await readFile(file, 'utf8')));
  } catch {
    return usualCosts;
  }
}
