// What a gate has done in its order. Most boxes are filled in any order. A few come after what is before them: they would
// have to be done again otherwise, or cannot be done.
import type { Expected } from './expected.ts';
import type { BoxSeen } from './gate.ts';

const isLaunch = (expects: Expected): boolean => expects.type === 'command' && expects.once === true;

/** The commit of a batch, a deployment, the tag of a version, and the documents that say its number. */
const isMadeAfter = (expects: Expected): boolean =>
  expects.type === 'commit' ||
  expects.type === 'version' ||
  (expects.type === 'file' && expects.version !== undefined) ||
  isLaunch(expects);

/** The boxes that are empty before this one in its gate. */
export const emptyBefore = (boxes: BoxSeen[], one: BoxSeen): BoxSeen[] =>
  boxes.slice(0, boxes.indexOf(one)).filter(({ status }) => status === 'empty');

/** The empty boxes that this one comes after: none when it can be filled now. */
export function waitsFor(boxes: BoxSeen[], one: BoxSeen): BoxSeen[] {
  // The commit of a batch holds all of it: it comes after every other box, wherever it is.
  if (one.expects.type === 'commit') return boxes.filter((box) => box !== one && box.status === 'empty');
  const before = emptyBefore(boxes, one);
  // A site answers once it is deployed.
  const isAfter = isMadeAfter(one.expects) || before.some(({ expects }) => isLaunch(expects));
  return isAfter ? before : [];
}
