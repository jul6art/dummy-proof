import { alone, readLines } from './files.ts';
import { gateOf, log } from './gate.ts';
import type { Project } from './project.ts';
import { pendingOf } from './questions.ts';
import { placeAtWork, readState, writeState } from './state.ts';

/** After so many refusals in a row, one more would change nothing: the person is needed. */
const patience = 3;
/** What the journal says when something moved. */
const progress = ['ticked', 'waived', 'signed', 'stage', 'batch', 'planned'];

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
    if (pending.some((one) => !('signature' in one))) return undefined;
    // What only the person can fill is not for the agent.
    const theirs = pending.flatMap((one) => ('signature' in one ? [one.signature.box] : []));
    const { boxes } = await gateOf(project, place);
    const missing = boxes.filter(({ id, status }) => status === 'empty' && !theirs.includes(id));
    if (missing.length === 0) return undefined;

    const events = (await readLines(project.root, '.dummy-proof/journal.jsonl')).map(({ event }) =>
      String(event),
    );
    const last = events.findLastIndex((event) => progress.includes(event));
    const refused = events.slice(last + 1).filter((event) => event === 'sent-back').length;
    if (refused >= patience) {
      if (!state.blocked) {
        await writeState(project.root, { ...state, blocked: new Date().toISOString() });
        await log(project, 'blocked', { place, boxes: missing.map(({ id }) => id) });
      }
      return undefined;
    }
    await log(project, 'sent-back', { place });
    const left = missing.map(({ id, label, last: attempt, stale }) => {
      const why = stale ? 'its files have changed since its proof' : attempt?.reason;
      const text = typeof label === 'string' ? label : (label.en ?? Object.values(label)[0]);
      return `- ${id}: ${text}${why ? ` (${why})` : ''}`;
    });
    const shown = left.length > 20 ? [...left.slice(0, 20), `- and ${left.length - 20} more`] : left;
    return [
      `The gate is closed: ${missing.length === 1 ? 'one box is' : `${missing.length} boxes are`} empty.`,
      ...shown,
      'Prove a box with the tool "prove". If you need the person, ask with the tool "ask", or "waiver_request".',
    ].join('\n');
  });
}
