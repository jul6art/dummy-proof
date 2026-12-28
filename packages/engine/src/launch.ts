// What does something out of this computer, like a deployment, starts when the person says so, each time: their agreement
// is for one launch, and goes with it.
import { isDeepStrictEqual } from 'node:util';
import { type Agreement, agreementOf, type Launch } from './agreements.ts';
import { EngineError } from './errors.ts';
import type { BoxSeen, Proof } from './gate.ts';
import type { Project } from './project.ts';
import { runningOf } from './running.ts';

/** What was asked, when nothing ran for it. */
export const askedIn = (box: string, command: string[], last?: Proof): Launch | undefined =>
  last?.reason === 'not-agreed' ? { box, command, at: last.at } : undefined;

/** The launch that waits for the person: the box was asked for, and nothing ran. The one that runs now was agreed to. */
export async function launchIn(
  project: Project,
  boxes: BoxSeen[],
  { launch }: Agreement,
): Promise<Launch | undefined> {
  for (const { id: box, status, expects, last } of boxes) {
    if (status !== 'empty' || expects.type !== 'command' || !expects.once) continue;
    const asked = askedIn(box, expects.command, last);
    if (asked && !isDeepStrictEqual(asked, launch))
      return (await runningOf(project))?.box === box ? undefined : asked;
  }
  return undefined;
}

/** The ones that this program has started. */
const taken = new Set<string>();

/**
 * Uses the agreement of the person for one launch, before it starts. It is for what was asked at that time, and only the app
 * could take it out of what it signed: who starts it asks for the next one at once, and the same agreement says nothing of it.
 */
export async function takeLaunch(project: Project, asked: Launch | undefined): Promise<boolean> {
  if (!asked) return false;
  const name = JSON.stringify([project.root, asked]);
  const { launch } = await agreementOf(project);
  if (!isDeepStrictEqual(asked, launch) || taken.has(name)) return false;
  taken.add(name);
  return true;
}

/** What comes before it in the gate is there first: a deployment is not what says that a variable is missing. */
export function checkOrder(boxes: BoxSeen[], id: string): void {
  const before = boxes.slice(
    0,
    boxes.findIndex((one) => one.id === id),
  );
  const empty = before.filter(({ status }) => status === 'empty').map((one) => one.id);
  if (empty.length > 0)
    throw new EngineError(
      'too-soon',
      `The box ${id} comes after these, which are empty: ${empty.join(', ')}`,
    );
}
