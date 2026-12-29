// What a project went on with while the person had said nothing: one list, for them to read when they want, and to change.
import { recordsOf } from './breakdown.ts';
import { samePlace } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone } from './files.ts';
import { gateOf, log } from './gate.ts';
import { mockupsOf } from './mockups.ts';
import { closedIn } from './pass.ts';
import type { Project } from './project.ts';
import type { Question } from './questions.ts';
import { type Repaired, repairedIn } from './repairs.ts';
import { askedIn, isTaken, type Ruling, rulingsOf } from './rulings.ts';
import { looksSecret } from './secrets.ts';
import { personFile, saidIn, say } from './signed.ts';

/** `stage`: the one that was at work. Signed, that stage and all that was taken in it are theirs. */
export type Without = {
  id: string;
  at: string;
  stage: number;
  /** What they said that they want in its place: the agent is told. */
  instead?: string;
} & (
  | { answer: { id: string; question: Question; ruling: Pick<Ruling, 'id' | 'answer'> } }
  /** The files of the start, in the first commit. */
  | { kit: { files: string[] } }
  | { mockup: { element: string; name: string; kept: string[] } }
  /** A decision record, or a change of one: `title` is the one of the file as it is now. */
  | { record: { path: string; number: string; title: string; isChange: boolean } }
  /** What the agent saw on the screens of a batch, that nobody else looked at. */
  | { screens: { batch: string } }
  /** What stopped the project, and that was put right: what a field of the identity sheet held before. */
  | { repaired: Pick<Repaired, 'repair' | 'field' | 'before'> }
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
      all.push({ id: name, at, stage: stageAt(at), answer: { id: name, question, ruling: { id, answer } } });
  }
  const { elements } = await mockupsOf(project);
  const records = new Map((await recordsOf(project)).map((one) => [one.path, one]));
  // Chosen or looked at again by the person, only their word is left.
  const isLast = (line: Record<string, unknown>, isSame: (other: Record<string, unknown>) => boolean) =>
    lines.findLast((one) => one.act === line.act && isSame(one)) === line;
  for (const line of lines.filter(isTaken)) {
    const at = String(line.at);
    const by = { at, stage: stageAt(at) };
    if (line.act === 'approve')
      all.push({ id: 'kit', ...by, kit: { files: Object.keys(Object(line.files)) } });
    if (line.act === 'choose' && isLast(line, ({ element }) => element === line.element)) {
      const element = elements.find(({ id }) => id === line.element);
      const kept = (element?.proposals ?? []).filter(({ id }) => element?.kept.includes(id));
      if (element && kept.length > 0)
        all.push({
          id: `mockup ${element.id}`,
          ...by,
          mockup: { element: element.id, name: element.name, kept: kept.map(({ title }) => title) },
        });
    }
    if (line.act === 'accept')
      for (const path of Object.keys(Object(line.records))) {
        const record = records.get(path);
        if (!record) continue;
        const { number, title } = record;
        all.push({
          id: `record ${path}`,
          ...by,
          record: { path, number, title, isChange: line.change !== undefined },
        });
      }
    if (line.act === 'look' && isLast(line, ({ place }) => samePlace(line.place as never, place)))
      all.push({
        id: `screens ${Object(line.place).batch}`,
        ...by,
        screens: { batch: String(Object(line.place).batch) },
      });
  }
  // Without a time, nothing here closed it: it is not known to have gone on without them.
  for (const { stage, at, isSigned: isTheirs } of closed)
    if (!isTheirs && at !== undefined)
      all.push({
        id: `stage ${stage}`,
        at,
        stage,
        passed: { print: (await gateOf(project, { stage })).print },
      });
  for (const { at, ...repaired } of await repairedIn(project))
    all.push({ id: `repair ${at}`, at, stage: stageAt(at), repaired });
  const wanted = new Map(
    lines.flatMap(({ act, decision, words }) =>
      act === 'instead' ? [[String(decision), String(words)] as const] : [],
    ),
  );
  return all
    .filter(({ stage }) => !isSigned(stage))
    .map((one) => {
      const instead = wanted.get(one.id);
      return instead === undefined ? one : { ...one, instead };
    })
    .sort((one, other) => (one.at < other.at ? -1 : one.at > other.at ? 1 : 0));
}

const longest = 4_000;

/**
 * The person wants something else than what was decided without them, in their own words: the agent is told, and does again
 * what depends on it. `about`: what it was, as they read it.
 */
export async function wantInstead(
  project: Project,
  { id, about, words }: { id: string; about: string; words: string },
): Promise<void> {
  const text = words.trim();
  if (!text || text.length > longest)
    throw new EngineError('damaged', `These words are empty, or over ${longest}`);
  if (looksSecret(text)) throw new EngineError('secret', 'These words hold what looks like a key');
  await alone(project.root, async () => {
    if (!(await decidedWithout(project)).some((one) => one.id === id))
      throw new EngineError('changed', 'This is not decided without the person any more');
    const at = new Date().toISOString();
    await say(project.root, personFile, {
      at,
      by: 'the person',
      act: 'instead',
      request: `instead ${at}`,
      decision: id,
      about: about.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').slice(0, 300),
      words: text,
    });
    await log(project, 'instead');
  });
}
