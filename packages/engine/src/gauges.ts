import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { replace } from './files.ts';

/** A part of what a plan allows, from 0 to 100, and when it starts again, in milliseconds. */
export interface Used {
  used: number;
  resetsAt?: number;
}

/** What an agent says of itself while it works. What it does not say is not there: nobody makes it up. */
export interface Gauge {
  session: string;
  model?: string;
  effort?: string;
  /** How full its memory of the conversation is, from 0 to 100. */
  context?: number;
  /** What the person has used of their plan, for the next hours and for the week. */
  plan?: Used;
  week?: Used;
  /** What the conversation would have cost so far, in dollars, at the price of the list. */
  cost?: number;
}

const word = (value: unknown, longest: number): string | undefined => {
  if (typeof value !== 'string') return undefined;
  // It goes to a terminal too, where these characters are orders.
  const plain = value.replace(/\p{Cc}/gu, '').trim();
  return plain && plain.length <= longest ? plain : undefined;
};
const number = (value: unknown, most: number): number | undefined =>
  typeof value === 'number' && value >= 0 && value <= most ? value : undefined;
function used(value: unknown): Used | undefined {
  const { used, resetsAt } = Object(value) as Record<string, unknown>;
  // Above its limit, it is full.
  const part = number(typeof used === 'number' ? Math.min(used, 100) : used, 100);
  const at = number(resetsAt, 8.64e15);
  return part === undefined ? undefined : { used: part, ...(at === undefined ? {} : { resetsAt: at }) };
}

/** Keeps what it knows, and nothing else of what is told. Nothing without a session. */
export function gaugeIn(value: unknown): Gauge | undefined {
  const said = Object(value) as Record<string, unknown>;
  const session = word(said.session, 100);
  if (session === undefined) return undefined;
  const known = {
    model: word(said.model, 80),
    effort: word(said.effort, 20),
    context: number(said.context, 100),
    plan: used(said.plan),
    week: used(said.week),
    cost: number(said.cost, 1e6),
  };
  return {
    session,
    ...(Object.fromEntries(Object.entries(known).filter(([, one]) => one !== undefined)) as Partial<Gauge>),
  };
}

/** The file of what the agent of a project says last, by the folder where it was started. */
export const gaugeFile = (project: string): string =>
  `${createHash('sha256').update(project).digest('hex').slice(0, 32)}.json`;

/** Writes beside, then moves: who writes can be stopped at any time, and who reads never sees half of it. */
export async function keepGauge(folder: string, project: string, gauge: Gauge): Promise<void> {
  await mkdir(folder, { recursive: true });
  const draft = join(folder, `${randomUUID()}.new`);
  await writeFile(draft, JSON.stringify(gauge));
  await replace(draft, join(folder, gaugeFile(project)));
}
