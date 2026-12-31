import { stringify } from 'yaml';
import { format } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone, write } from './files.ts';
import { type BoxSeen, gateOf, log } from './gate.ts';
import { explained, type MovedTests, type Reason, reasonsFile, reasonsOf } from './names.ts';
import type { Project } from './project.ts';
import { looksSecret } from './secrets.ts';
import { placeAtWork, readState } from './state.ts';

const most = 100;
const longest = 400;
/** Shorter, they would be in any name. */
const shortest = 3;

/** What the last run of the tests of a batch says that the suite has lost and gained, with the reasons as they are now. */
export async function movedIn(
  { root }: Project,
  batch: string,
  boxes: BoxSeen[],
): Promise<{ gone?: MovedTests; came?: MovedTests }> {
  const last = boxes
    .flatMap(({ expects, last }) => (last && ['acceptance', 'tests'].includes(expects.type) ? [last] : []))
    .filter(({ gone, came }) => gone || came)
    .toSorted((one, other) => Date.parse(one.at) - Date.parse(other.at))
    .at(-1);
  return {
    ...(last?.gone ? { gone: explained(last.gone, await reasonsOf(root, batch)) } : {}),
    ...(last?.came ? { came: last.came } : {}),
  };
}

export const unexplained = (gone?: MovedTests): string[] =>
  gone?.tests.flatMap(({ name, why }) => (why ? [] : [name])) ?? [];

const line = (value: unknown, what: string, least = 1): string => {
  const text = typeof value === 'string' ? value.normalize().replace(/\s+/g, ' ').trim() : '';
  if (text.length < least || text.length > longest)
    throw new EngineError('damaged', `Each reason has ${what}`);
  if (looksSecret(text)) throw new EngineError('secret', 'This looks like it holds a key');
  return text;
};

/** Says why tests went away, all of them at once. It says which ones have no reason yet. */
export async function explainGone(project: Project, given: unknown): Promise<string[]> {
  return alone(project.root, async () => {
    const place = placeAtWork(await readState(project));
    if (!('batch' in place)) throw new EngineError('not-at-work', 'No batch is at work');
    if (!Array.isArray(given) || given.length > most)
      throw new EngineError('damaged', `The reasons are a list, of ${most} at most`);
    const reasons = given.map((one): Reason => {
      const { tests, why } = Object(one) as Record<string, unknown>;
      return {
        tests: line(tests, `its tests: words of their names, ${shortest} letters at least`, shortest),
        why: line(why, 'its why'),
      };
    });
    const { gone } = await movedIn(project, place.batch, (await gateOf(project, place)).boxes);
    const names = gone?.tests.map(({ name }) => name) ?? [];
    const none = reasons.find(({ tests }) => !names.some((name) => name.includes(tests)));
    // Of a long list, some are not named.
    if (none && names.length === (gone?.count ?? 0))
      throw new EngineError('unknown', `No test that went away has these words in its name: ${none.tests}`);
    await write(project.root, reasonsFile(place.batch), stringify({ reasons }, format));
    await log(project, 'tests-gone', { batch: place.batch, reasons: reasons.length });
    return gone ? unexplained(explained(gone, reasons)) : [];
  });
}
