// The go-live is for who wants it. The person passes it, as late as in the middle of it: the project is for nobody else, they
// see to it themselves, or they do not know how. Nothing goes online then, and nothing that was proven is lost.
import { isDeepStrictEqual } from 'node:util';
import { type BoxTemplate, instantiate, readChecklist, writeChecklist } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone } from './files.ts';
import { log } from './gate.ts';
import { usualIn } from './identity.ts';
import { fillIdentity } from './kickoff.ts';
import { goLive } from './online.ts';
import { type PackSources, packsOf } from './packs.ts';
import { type Project, readSheet } from './project.ts';
import { isTaken, rulingsOf } from './rulings.ts';
import { settle } from './settle.ts';
import { placeAtWork, readState, writeState } from './state.ts';

/** Whether the go-live is what the project is at. */
export const isAtGoLive = async (project: Project): Promise<boolean> =>
  isDeepStrictEqual(placeAtWork(await readState(project)), { stage: goLive });

const asked = (boxes: Pick<BoxTemplate, 'id' | 'expects'>[]) =>
  boxes.map(({ id, expects }) => ({ id, expects }));

/**
 * Once the sheet says that nothing goes online, the go-live at work has the boxes that the packs keep for that. What the
 * sheet proves is ticked: it was said. Says whether the project had other ones until then.
 */
export async function settleOnline(project: Project, sources: PackSources): Promise<boolean> {
  const place = { stage: goLive };
  const isOff = async () =>
    (await isAtGoLive(project)) && usualIn(await readSheet(project.root), 'goesOnline') === 'no';
  if (!(await isOff())) return false;
  const boxes = (await packsOf(project, sources)).stages[goLive] ?? [];
  const isChanged = await alone(project.root, async () => {
    if (!(await isOff())) return false;
    const now = (await readChecklist(project, place)).document.toJS() as { boxes: BoxTemplate[] };
    if (isDeepStrictEqual(asked(now.boxes), asked(boxes))) return false;
    await writeChecklist(project.root, place, instantiate(boxes, 'the go-live'));
    const { blocked: _, ...state } = await readState(project);
    await writeState(project.root, { ...state, status: 'open' });
    await log(project, 'skipped', { place });
    return true;
  });
  await settle(project, place, ({ type }) => type === 'identity');
  return isChanged;
}

/** Whether the person has not said, since the go-live is at work, that they want the project online from here. */
export async function isToAskOnline(project: Project): Promise<boolean> {
  if (!(await isAtGoLive(project))) return false;
  const { since } = await readChecklist(project, { stage: goLive });
  const said = (await rulingsOf(project)).findLast((one) => one.field === 'goesOnline' && !isTaken(one));
  return !said || said.at < since;
}

/** The person passes the go-live: the sheet says so. Refused at any other stage, where nothing is asked for it. */
export async function skipOnline(project: Project, sources: PackSources): Promise<void> {
  if (!(await isAtGoLive(project))) throw new EngineError('not-at-work', 'The go-live is not at work');
  if (usualIn(await readSheet(project.root), 'goesOnline') !== 'no')
    await fillIdentity(project, { goesOnline: 'no' });
  await settleOnline(project, sources);
}
