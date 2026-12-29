// What a project went on with while the person had said nothing: one list, for them to read when they want, and to change.
import { recordsOf } from './breakdown.ts';
import { samePlace } from './checklist.ts';
import { gateOf } from './gate.ts';
import { mockupsOf } from './mockups.ts';
import { closedIn } from './pass.ts';
import type { Project } from './project.ts';
import type { Question } from './questions.ts';
import { askedIn, isTaken, type Ruling, rulingsOf } from './rulings.ts';
import { saidIn } from './signed.ts';

/** `stage`: the one that was at work. Signed, that stage and all that was taken in it are theirs. */
export type Without = { at: string; stage: number } & (
  | { answer: { id: string; question: Question; ruling: Pick<Ruling, 'id' | 'answer'> } }
  /** The files of the start, in the first commit. */
  | { kit: { files: string[] } }
  | { mockup: { element: string; name: string; kept: string[] } }
  /** A decision record, or a change of one: `title` is the one of the file as it is now. */
  | { record: { path: string; number: string; title: string; isChange: boolean } }
  /** What the agent saw on the screens of a batch, that nobody else looked at. */
  | { screens: { batch: string } }
  /** The stage itself, that nobody signed: `print` is the mark of its gate. */
  | { passed: { print: string } }
);

/** The oldest first. Empty in a project that waits for the person, and once they have signed or answered it all. */
export async function decidedWithout(project: Project): Promise<Without[]> {
  const { root } = project;
  const [lines, rulings, asked, closed] = await Promise.all([
    saidIn(root),
    rulingsOf(project),
    askedIn(root),
    closedIn(project),
  ]);
  const openings = lines.flatMap(({ act, at, place }) => {
    const { stage } = Object(place) as { stage?: unknown };
    return act === 'open' && typeof stage === 'number' ? [{ at: String(at), stage }] : [];
  });
  const stageAt = (at: string) => openings.findLast((one) => one.at <= at)?.stage ?? 0;
  const isSigned = (stage: number) => closed.some((one) => one.stage === stage && one.isSigned);
  const all: Without[] = [];
  for (const ruling of rulings.filter(isTaken)) {
    const { id, at, answer, question: name } = ruling;
    const question = asked.find((one) => one.id === name)?.question as Question | undefined;
    if (question)
      all.push({ at, stage: stageAt(at), answer: { id: name, question, ruling: { id, answer } } });
  }
  const { elements } = await mockupsOf(project);
  const records = new Map((await recordsOf(project)).map((one) => [one.path, one]));
  // Chosen or looked at again by the person, only their word is left.
  const isLast = (line: Record<string, unknown>, isSame: (other: Record<string, unknown>) => boolean) =>
    lines.findLast((one) => one.act === line.act && isSame(one)) === line;
  for (const line of lines.filter(isTaken)) {
    const at = String(line.at);
    const by = { at, stage: stageAt(at) };
    if (line.act === 'approve') all.push({ ...by, kit: { files: Object.keys(Object(line.files)) } });
    if (line.act === 'choose' && isLast(line, ({ element }) => element === line.element)) {
      const element = elements.find(({ id }) => id === line.element);
      const kept = (element?.proposals ?? []).filter(({ id }) => element?.kept.includes(id));
      if (element && kept.length > 0)
        all.push({
          ...by,
          mockup: { element: element.id, name: element.name, kept: kept.map(({ title }) => title) },
        });
    }
    if (line.act === 'accept')
      for (const path of Object.keys(Object(line.records))) {
        const record = records.get(path);
        if (!record) continue;
        const { number, title } = record;
        all.push({ ...by, record: { path, number, title, isChange: line.change !== undefined } });
      }
    if (line.act === 'look' && isLast(line, ({ place }) => samePlace(line.place as never, place)))
      all.push({ ...by, screens: { batch: String(Object(line.place).batch) } });
  }
  for (const { stage, at = '', isSigned: isTheirs } of closed)
    if (!isTheirs) all.push({ at, stage, passed: { print: (await gateOf(project, { stage })).print } });
  return all
    .filter(({ stage }) => !isSigned(stage))
    .sort((one, other) => (one.at < other.at ? -1 : one.at > other.at ? 1 : 0));
}
