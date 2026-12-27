// What does something out of this computer, like a deployment, starts when the person says so, each time: their agreement
// is for one launch, and goes with it.
import { type Agreement, agreementOf, changeAgreement, holds } from './agreements.ts';
import { EngineError } from './errors.ts';
import type { BoxSeen } from './gate.ts';
import type { Project } from './project.ts';

export interface Launch {
  box: string;
  command: string[];
  /** When it was asked: the person agrees to this one. */
  at: string;
}

/** The launch that waits for the person: the box was asked for, and nothing ran. */
export function launchIn(boxes: BoxSeen[], { launches }: Agreement): Launch | undefined {
  for (const { id: box, status, expects, last } of boxes) {
    if (status !== 'empty' || expects.type !== 'command' || !expects.once) continue;
    const { command } = expects;
    if (last?.reason === 'not-agreed' && !holds(launches, command)) return { box, command, at: last.at };
  }
  return undefined;
}

/** Uses the agreement of the person for one launch, before it starts: stopped on its way, it is asked again too. */
export async function takeLaunch(project: Project, command: string[]): Promise<boolean> {
  if (!holds((await agreementOf(project)).launches, command)) return false;
  return changeAgreement(project, ({ launches, ...rest }) => ({
    ...rest,
    launches: launches.filter((one) => !holds([one], command)),
  }));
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
