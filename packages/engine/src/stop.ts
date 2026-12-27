import { isLeft } from './breakdown.ts';
import type { Expected } from './expected.ts';
import { alone, readLines } from './files.ts';
import { gateOf, lineOf, log } from './gate.ts';
import { screensLeft } from './looks.ts';
import { keptFolder, mockupsOf } from './mockups.ts';
import type { Project } from './project.ts';
import { isOfRecord, pendingOf, untold } from './questions.ts';
import { placeAtWork, readState, writeState } from './state.ts';
import { isUnder } from './tree.ts';

/** After so many refusals in a row, one more would change nothing: the person is needed. */
const patience = 3;
export const strayed = 'The gate is closed: these files changed, and the stage does not allow it.';
/** What the journal says when something moved. */
const progress = [
  'accepted',
  'drawn',
  'chosen',
  'ticked',
  'waived',
  'signed',
  'ruled',
  'kept',
  'stage',
  'batch',
  'returned',
  'planned',
  'finding',
  'taken',
  'looked',
  'delivered',
];

/** The app makes these, once the person has chosen: the agent has nothing to do for them. With nothing to draw, it proves them. */
const isMade = (expects: Expected): boolean =>
  expects.type === 'brand' ||
  (expects.type === 'mockups' && expects.holds === 'images') ||
  (expects.type === 'signature' && !!expects.of?.every((path) => isUnder(path, keptFolder)));

/**
 * Why the agent cannot stop now, or nothing when it can: every box it can fill is full, the person has something to
 * answer, or the agent has been sent back three times and no box has moved. The project is then blocked, its gate still closed.
 * Interrupted by the person, the agent stops without asking: nothing comes here.
 */
export async function refusalToStop(project: Project): Promise<string | undefined> {
  return alone(project.root, async () => {
    const state = await readState(project);
    const place = placeAtWork(state);
    const pending = await pendingOf(project);
    if (pending.some((one) => 'id' in one || 'change' in one)) return undefined;
    // They answered while it worked: it is told once it has stopped.
    if ((await untold(project)).length > 0) return undefined;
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
    // The app is about to take them.
    const isTaking = (await screensLeft(project)) !== undefined;
    const missing = boxes.filter(
      ({ id, status, expects }) =>
        status === 'empty' &&
        !theirs.includes(id) &&
        !isOfRecord(expects) &&
        (isNothing || !isMade(expects)) &&
        !(isTaking && expects.type === 'screens'),
    );
    if (missing.length === 0 && strays.length === 0) return undefined;
    // Between two batches, the person starts the next one.
    const isBetween =
      state.stage === 4 && 'stage' in place && state.batches.some(({ status }) => isLeft(status));
    if (isBetween && strays.length === 0) return undefined;

    const events = (await readLines(project.root, '.dummy-proof/journal.jsonl')).map(({ event }) =>
      String(event),
    );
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
    return [
      ...(left.length > 0 ? [empty, ...several(left), 'Prove a box with the tool "prove".'] : []),
      ...(strays.length > 0
        ? [strayed, ...several(strays.map((name) => `- ${name}`)), 'Put them back as they were.']
        : []),
      'If you need the person, ask with the tool "ask", or "waiver_request".',
    ].join('\n');
  });
}
