import type { Place } from './checklist.ts';
import { unlessOutside } from './errors.ts';
import { type Context, evidenceOf } from './evidence.ts';
import type { Expected } from './expected.ts';
import { gateOf } from './gate.ts';
import type { Project } from './project.ts';
import { prove } from './prove.ts';

/** What the engine reads by itself, without a program nor the word of anybody. */
const readAlone = [
  'file',
  'identity',
  'license',
  'rulings',
  'mockups',
  'brand',
  'breakdown',
  'delivery',
  'lookups',
];

/** Ticks the boxes that can be, now that the person has done their part. The others stay as they were. */
export async function settle(
  project: Project,
  place: Place,
  isAsked: (expects: Expected) => boolean = () => true,
): Promise<void> {
  for (const { id, status, expects } of (await gateOf(project, place)).boxes) {
    if (!isAsked(expects)) continue;
    // The tests of the batches are run.
    const isRun = expects.type === 'breakdown' && expects.holds === 'tests';
    const isRead =
      !isRun &&
      readAlone.includes(expects.type) &&
      !(await evidenceOf(project.root, expects, {} as Context).catch(unlessOutside))?.reason;
    // Approved again, it is not the same files any more.
    const isKit = expects.type === 'kit' && status !== 'waived';
    if (isKit || (status === 'empty' && isRead)) await prove(project, place, id);
  }
}
