import { type Box, type Checklist, type Place, readChecklist, samePlace } from './checklist.ts';
import { readLines } from './files.ts';
import type { Project } from './project.ts';
import { rulingsOf } from './rulings.ts';
import { isUnder } from './tree.ts';

/** What the person did, one line for each: they signed, waived, refused, or approved. */
export const personFile = '.dummy-proof/person.jsonl';

/** What the person did in a gate, since its checklist is there. */
export async function wordsOf(
  root: string,
  place: Place,
  { since }: Checklist,
): Promise<Record<string, unknown>[]> {
  return (await readLines(root, personFile)).filter(
    ({ at, place: its }) => samePlace(place, its) && Date.parse(String(at)) >= Date.parse(since),
  );
}

const asksToSign = ({ expects }: Box, name: string): boolean =>
  expects.type === 'signature' && (expects.of ?? []).some((path) => isUnder(name, path));

/**
 * Whether the person signed this file in the gate of a stage, in each box that asks for it, and gave no ruling since. A
 * ruling opens it again: it has to be written there, and what is written then is signed again.
 */
export async function isSettled(project: Project, stage: number, name: string): Promise<boolean> {
  const place = { stage };
  const checklist = await readChecklist(project, place).catch(() => undefined);
  const boxes = checklist?.boxes.filter((box) => asksToSign(box, name)) ?? [];
  if (!checklist || boxes.length === 0) return false;
  const words = await wordsOf(project.root, place, checklist);
  const signed = boxes.map(({ id }) => words.findLast(({ act, box }) => act === 'sign' && box === id)?.at);
  if (!signed.every((at) => typeof at === 'string')) return false;
  const last = signed.toSorted().at(-1) ?? '';
  return !(await rulingsOf(project)).some(({ at }) => at > last);
}
