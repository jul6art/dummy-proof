// What does something out of this computer, like a deployment, starts when the person says so, each time: their agreement
// is for one launch of the code that was there, and goes with it.
import { isDeepStrictEqual } from 'node:util';
import { type Agreed, type Agreement, agreementOf, changeAgreement, type Launch } from './agreements.ts';
import { EngineError } from './errors.ts';
import { type BoxSeen, gateOf, type Proof } from './gate.ts';
import type { Project } from './project.ts';
import { runningOf } from './running.ts';
import { placeAtWork, readState } from './state.ts';
import { filesCovered, printOf, treeOf } from './tree.ts';

/** What was asked, when nothing ran for it. */
export const askedIn = (box: string, command: string[], last?: Proof): Launch | undefined =>
  last?.reason === 'not-agreed' ? { box, command, at: last.at } : undefined;

/** The mark of the code as it is now. */
const codeNow = async (root: string): Promise<string> =>
  printOf(await treeOf(root, (await filesCovered(root)) ?? []));

/** Whether the person said yes to what is asked, with the code that is there now: another one is not what they had. */
async function isAgreedTo({ root }: Project, asked: Launch, launch: Agreed | undefined): Promise<boolean> {
  if (!launch) return false;
  const { tree, ...one } = launch;
  return isDeepStrictEqual(one, asked) && tree === (await codeNow(root));
}

/** The person says yes. There is one at a time: the one before has started, or is not asked for any more. */
export async function agreeToLaunch(project: Project, asked: Launch): Promise<boolean> {
  const launch = { ...asked, tree: await codeNow(project.root) };
  return changeAgreement(project, (before) => ({ ...before, launch }));
}

/**
 * Takes the word of the person back once it has served. Only the app can: whatever another program puts back after that, a
 * session that starts later finds nothing to use.
 */
export async function forgetLaunch(project: Project): Promise<void> {
  const { launch } = await agreementOf(project);
  if (!launch) return;
  const { boxes } = await gateOf(project, placeAtWork(await readState(project)));
  const last = boxes.find(({ id }) => id === launch.box)?.last;
  if (askedIn(launch.box, launch.command, last)?.at === launch.at) return;
  await changeAgreement(project, ({ launch: now, ...rest }) =>
    now && !isDeepStrictEqual(now, launch) ? { ...rest, launch: now } : rest,
  );
}

/** The launch that waits for the person: the box was asked for, and nothing ran. The one that runs now was agreed to. */
export async function launchIn(
  project: Project,
  boxes: BoxSeen[],
  { launch }: Agreement,
): Promise<Launch | undefined> {
  for (const { id: box, status, expects, last } of boxes) {
    if (status !== 'empty' || expects.type !== 'command' || !expects.once) continue;
    const asked = askedIn(box, expects.command, last);
    if (asked && !(await isAgreedTo(project, asked, launch)))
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
  if (taken.has(name) || !(await isAgreedTo(project, asked, launch))) return false;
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
