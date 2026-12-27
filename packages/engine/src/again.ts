// The proofs of a gate, taken again by the app before it closes it. The agent takes them as it works, under the account of
// the person: what a program writes in their place does not hold here.
import type { Place } from './checklist.ts';
import type { Expected } from './expected.ts';
import { type BoxSeen, gateOf } from './gate.ts';
import type { Project } from './project.ts';
import { isRun, prove, type Suites } from './prove.ts';
import { isWatched, ofAppIn } from './signed.ts';

/** What cannot be done twice: a deployment is not made again to see, and the tests that were red are green by now. */
const isPast = (expects: Expected): boolean =>
  (expects.type === 'command' && expects.once === true) ||
  (expects.type === 'acceptance' && expects.holds === 'red');

/** The full boxes whose proof the app has not taken by itself. */
async function leftIn({ root }: Project, boxes: BoxSeen[]): Promise<BoxSeen[]> {
  const isOurs = await ofAppIn(root);
  return boxes.filter(
    ({ status, expects, last }) => status === 'ticked' && !isPast(expects) && !(last && isOurs(last)),
  );
}

/** Whether the app has read by itself all that a gate rests on. Always by hand, where there is no app. */
export async function isProvenHere(project: Project, place: Place): Promise<boolean> {
  return !isWatched() || (await leftIn(project, (await gateOf(project, place)).boxes)).length === 0;
}

/** Whether something of a gate is still to run by the app. */
export async function hasToRun(project: Project, place: Place): Promise<boolean> {
  if (!isWatched()) return false;
  const left = await leftIn(project, (await gateOf(project, place)).boxes);
  return left.some(({ expects }) => isRun(expects));
}

/**
 * Reads each box of an open gate again, and runs what the app has not run by itself. The ones that do not hold are empty
 * again, and come back. A signature is looked for once more: its proof is only a file.
 */
export async function proveAgain(
  project: Project,
  place: Place,
  { env, signal }: { env?: NodeJS.ProcessEnv; signal?: AbortSignal } = {},
): Promise<string[]> {
  const { open, boxes } = await gateOf(project, place);
  if (!open) return [];
  const toRun = new Set((await leftIn(project, boxes)).map(({ id }) => id));
  const suites: Suites = new Map();
  const lost: string[] = [];
  // What is only read comes first: nothing runs for a gate that is closed.
  const all = boxes.toSorted((one, other) => Number(isRun(one.expects)) - Number(isRun(other.expects)));
  for (const { id, status, expects } of all) {
    if (signal?.aborted) break;
    if (status !== 'ticked' || isPast(expects)) continue;
    if (isRun(expects) && (lost.length > 0 || !toRun.has(id))) continue;
    const { passed, reason } = await prove(project, place, id, {
      suites,
      ...(env ? { env } : {}),
      ...(signal ? { signal } : {}),
    });
    if (!passed && reason !== 'cancelled') lost.push(id);
  }
  return lost;
}
