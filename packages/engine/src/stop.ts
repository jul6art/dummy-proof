import { asideOf } from './away.ts';
import { isLeft } from './breakdown.ts';
import type { Place } from './checklist.ts';
import type { Expected } from './expected.ts';
import { alone, readLines } from './files.ts';
import { type BoxSeen, gateOf, isLacking, lineOf, log } from './gate.ts';
import { fieldsToAsk, identityOf } from './identity.ts';
import { screensLeft } from './looks.ts';
import { keptFolder, mockupsOf } from './mockups.ts';
import { waitsFor } from './order.ts';
import { isFree } from './pace.ts';
import type { Project } from './project.ts';
import { isOfRecord, type Pending, pendingOf, untold } from './questions.ts';
import { agentsLook } from './screens.ts';
import { settle } from './settle.ts';
import { isDaily } from './small.ts';
import { placeAtWork, readState, type State, writeState } from './state.ts';
import { thereLeft } from './there.ts';
import { isUnder } from './tree.ts';

/** After so many refusals in a row, one more would change nothing: the person is needed. */
const patience = 3;
/** Nothing for the agent to do: it says it, and does not write there. */
export const movedElsewhere =
  'The gate is closed: something else than the app changed the state of the project. Tell the person, who looks at it in the app, and change nothing of it.';
/** In a project that goes on without the person. */
export const lookYourself: string =
  'Nobody looks at the images of this batch for you. Read each one, as the tool "state" names them, correct what is wrong, ' +
  'then say what you see with the tool "screens_read".';
export const strayed = 'The gate is closed: these files changed, and the stage does not allow it.';
/** What the journal says when something moved. */
const progress = [
  'accepted',
  'drawn',
  'chosen',
  'ticked',
  'waived',
  'signed',
  'passed',
  'skipped',
  'read-screens',
  'ruled',
  'kept',
  'stage',
  'batch',
  'returned',
  'aside',
  'taken-out',
  'planned',
  'finding',
  'taken',
  'looked',
  'delivered',
  'small',
];

/** The app makes these, once the person has chosen: the agent has nothing to do for them. With nothing to draw, it proves them. */
const isMade = (expects: Expected): boolean =>
  expects.type === 'brand' ||
  (expects.type === 'mockups' && expects.holds === 'images') ||
  (expects.type === 'signature' && !!expects.of?.every((path) => isUnder(path, keptFolder)));

/**
 * The boxes of the kickoff that wait for the person alone. The agent asks for some fields of the sheet: once they are there,
 * the others are filled in the app, and the starter kit and its first commit come after them. The app proves the sheet with the kit.
 */
async function isInTheirSheet(project: Project, boxes: BoxSeen[]): Promise<(expects: Expected) => boolean> {
  const { missing } = await identityOf(project);
  if (missing.some((field) => fieldsToAsk.includes(field))) return () => false;
  const isKitLeft = boxes.some(({ status, expects }) => expects.type === 'kit' && status === 'empty');
  if (missing.length === 0 && !isKitLeft) return () => false;
  return (expects) =>
    expects.type === 'kit' || expects.type === 'license' || (expects.type === 'identity' && !expects.of);
}

/** The boxes that the agent can fill now, and the files that the stage does not allow. The other boxes wait for the person, or for the app. */
async function leftIn(
  project: Project,
  place: Place,
  pending: Pending[],
): Promise<{ missing: BoxSeen[]; strays: string[] }> {
  // What only the person can fill is not for the agent.
  const theirs = pending.flatMap((one) => {
    if ('signature' in one) return [one.signature.box];
    if ('kit' in one) return [one.kit.box];
    if ('mockups' in one) return [one.mockups.box];
    if ('records' in one) return [one.records.box];
    if ('screens' in one) return [one.screens.box];
    return 'agreement' in one ? [one.agreement.box] : [];
  });
  const { boxes, strays } = await gateOf(project, place);
  const { isNothing } = await mockupsOf(project);
  const isInSheet = await isInTheirSheet(project, boxes);
  // The app is about to take them.
  const isTaking = (await screensLeft(project)) !== undefined;
  const isTakingThere = (await thereLeft(project)).some(({ failed }) => !failed);
  // It has said what it saw, and the app is about to keep it.
  const isRead = 'batch' in place && (await agentsLook(project, place.batch)) !== undefined;
  const isForIt = ({ id, expects }: BoxSeen) =>
    !theirs.includes(id) &&
    !isOfRecord(expects) &&
    !isInSheet(expects) &&
    // The app looks them up.
    expects.type !== 'lookups' &&
    (isNothing || !isMade(expects)) &&
    !(isTaking && (expects.type === 'screens' || expects.type === 'faults')) &&
    !(isRead && expects.type === 'screens') &&
    !(isTakingThere && expects.type === 'mockups');
  const missing = boxes.filter(
    (one) => isLacking(one) && isForIt(one) && waitsFor(boxes, one).every(isForIt),
  );
  return { missing, strays };
}

/** Their word fills these, and the app ticks them an instant after it: an agent that stops in between is not sent back. */
async function settleTheirWord(project: Project): Promise<void> {
  const { isNothing } = await mockupsOf(project);
  await settle(
    project,
    placeAtWork(await readState(project)),
    (expects) =>
      (expects.type === 'breakdown' && expects.holds === 'accepted') ||
      (expects.type === 'mockups' && expects.holds === 'choices' && !isNothing),
  );
}

/** They have something to answer, or have answered while the agent worked: it is told once it has stopped. */
const isTheirTurn = async (project: Project, pending: Pending[]): Promise<boolean> =>
  pending.some((one) => 'id' in one || 'change' in one || 'small' in one) ||
  (await untold(project)).length > 0;

/** The boxes that are for the agent to fill now: none when it waits for the person. */
export async function leftForAgent(project: Project): Promise<BoxSeen[]> {
  const pending = await pendingOf(project);
  if (await isTheirTurn(project, pending)) return [];
  return (await leftIn(project, placeAtWork(await readState(project)), pending)).missing;
}

/** The person is away: once for each question, the agent is told what it can go on with. Its answer comes when they are back. */
async function goOnWithout(project: Project, state: State, pending: Pending[]): Promise<string | undefined> {
  // Nothing waits for them in a project that goes on alone.
  if ((await isFree(project.root)) || (await untold(project)).length > 0) return undefined;
  const held = await asideOf(project, state);
  if (!held) return undefined;
  const events = (await readLines(project.root, '.dummy-proof/journal.jsonl')).map(({ event }) => event);
  if (events.lastIndexOf('sent-back') > events.lastIndexOf('asked')) return undefined;
  const { missing } = await leftIn(project, placeAtWork(state), pending);
  if (!held.next && missing.length === 0) return undefined;
  await log(project, 'sent-back', { place: placeAtWork(state) });
  return [
    'The person is away, and answers when they are back. Go on with what does not need their answer:',
    ...missing.slice(0, 20).map(lineOf),
    ...(held.next
      ? [
          `When nothing is left of this batch without it, put it aside with the tool "batch_aside": "${held.next}" takes its place.`,
        ]
      : []),
    'Then stop.',
  ].join('\n');
}

/**
 * Why the agent cannot stop now, or nothing when it can: every box it can fill is full, the person has something to
 * answer, or the agent has been sent back three times and no box has moved. The project is then blocked, its gate still closed.
 * Interrupted by the person, the agent stops without asking: nothing comes here.
 */
export async function refusalToStop(project: Project): Promise<string | undefined> {
  await settleTheirWord(project);
  return alone(project.root, async () => {
    const state = await readState(project);
    const place = placeAtWork(state);
    const pending = await pendingOf(project);
    if (await isTheirTurn(project, pending)) return goOnWithout(project, state, pending);
    const events = (await readLines(project.root, '.dummy-proof/journal.jsonl')).map(({ event }) =>
      String(event),
    );
    // Signed while it worked: this turn is of the stage before, and the app leads it to the boxes of the next one after it.
    const turn = events.lastIndexOf('session/UserPromptSubmit');
    const isOfBefore = turn >= 0 && events.lastIndexOf('stage') > turn;
    const { missing: empties, strays } = await leftIn(project, place, pending);
    const missing = isOfBefore ? [] : empties;
    if (missing.length === 0 && strays.length === 0) return undefined;
    // Between two batches, the person starts the next one.
    // Between two small ones too: the next one starts from what they want changed.
    const isBetween =
      state.stage === 4 &&
      'stage' in place &&
      (state.batches.some(({ status }) => isLeft(status)) || (await isDaily(project, state)));
    if (isBetween && strays.length === 0) return undefined;

    const last = events.findLastIndex((event) => progress.includes(event));
    const refused = events.slice(last + 1).filter((event) => event === 'sent-back').length;
    if (refused >= patience) {
      if (!state.blocked) {
        await writeState(project.root, { ...state, blocked: new Date().toISOString() });
        await log(project, 'blocked', { place, boxes: missing.map(({ id }) => id), files: strays });
      }
      return undefined;
    }
    await log(project, 'sent-back', { place });
    const left = missing.map(lineOf);
    const several = (lines: string[]) =>
      lines.length > 20 ? [...lines.slice(0, 20), `- and ${lines.length - 20} more`] : lines;
    const empty = `The gate is closed: ${left.length === 1 ? 'one box is' : `${left.length} boxes are`} empty.`;
    const isAlone = await isFree(project.root);
    const isToLook = isAlone && missing.some(({ last }) => last?.reason === 'not-seen-yet');
    return [
      ...(left.length > 0 ? [empty, ...several(left), 'Prove a box with the tool "prove".'] : []),
      ...(isToLook ? [lookYourself] : []),
      ...(strays.length > 0
        ? [strayed, ...several(strays.map((name) => `- ${name}`)), 'Put them back as they were.']
        : []),
      isAlone
        ? 'Nobody is waited for: what you would choose is what the project goes on with. Ask it with the tool "ask", with ' +
          'what you recommend, then stop: you go on right after.'
        : 'If you need the person, ask with the tool "ask", or "waiver_request".',
    ].join('\n');
  });
}
