import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { agreementOf, commandFor } from './agreements.ts';
import type { Place } from './checklist.ts';
import { samePlace } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone, append, readLines } from './files.ts';
import { boxAtWork, gateOf, log } from './gate.ts';
import { type Project, readSheet } from './project.ts';
import { placeAtWork, readState } from './state.ts';
import { filesAt, isUnder } from './tree.ts';

export interface Question {
  text: string;
  options: string[];
  /** One of the options, and why the agent would take it. */
  recommended: string;
  why: string;
}

/** What waits for the person: an answer, a waiver, their agreement or a signature. Only they give one, in the app. */
export type Pending =
  | { id: string; at: string; question: Question }
  | { id: string; at: string; waiver: { place: Place; why: string } & ({ box: string } | { file: string }) }
  | { agreement: { place: Place; box: string; command: string[] } }
  | { signature: { place: Place; box: string } };

const file = '.dummy-proof/questions.jsonl';
const longest = 4_000;

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= longest;

function checkQuestion(value: unknown): Question {
  const { text, options, recommended, why } = Object(value) as Record<string, unknown>;
  if (!isText(text) || !isText(why)) throw new EngineError('damaged', 'A question has a text, and a why');
  if (!Array.isArray(options) || options.length < 2 || options.length > 10 || !options.every(isText)) {
    throw new EngineError('damaged', 'A question has from two to ten options');
  }
  if (
    typeof recommended !== 'string' ||
    !options.includes(recommended) ||
    new Set(options).size < options.length
  ) {
    throw new EngineError(
      'damaged',
      'One of the options is the recommended one, and no option is there twice',
    );
  }
  return { text, options, recommended, why };
}

async function add(project: Project, entries: object[]): Promise<string[]> {
  const at = new Date().toISOString();
  const ids: string[] = [];
  for (const entry of entries) {
    const id = `q-${at.replace(/\D/g, '').slice(0, 14)}-${randomBytes(3).toString('hex')}`;
    await append(project.root, file, { id, at, ...entry });
    ids.push(id);
  }
  await log(project, 'asked', { questions: ids });
  return ids;
}

/** Puts questions in front of the person. They answer when they want: nobody waits here. */
export async function ask(project: Project, questions: Question[]): Promise<string[]> {
  if (!Array.isArray(questions) || questions.length === 0 || questions.length > 20) {
    throw new EngineError('damaged', 'From one to twenty questions at a time');
  }
  const entries = questions.map((question) => ({ question: checkQuestion(question) }));
  return alone(project.root, async () => {
    await readState(project);
    return add(project, entries);
  });
}

/** Asks the person to let a box go without its proof, or a file that the stage does not allow stay as it is. */
export async function requestWaiver(
  project: Project,
  place: Place,
  what: string,
  why: string,
): Promise<string> {
  if (!isText(why)) throw new EngineError('damaged', 'A request for a waiver says why');
  return alone(project.root, async () => {
    const isStray = (await gateOf(project, place)).strays.some((name) => isUnder(name, what));
    if (!isStray) await boxAtWork(project, place, what);
    const [id = ''] = await add(project, [
      { waiver: { place, ...(isStray ? { file: what } : { box: what }), why } },
    ]);
    return id;
  });
}

/**
 * What waits for the person: what they were asked, the oldest first, then the commands they have not agreed to, and the
 * boxes they can sign. A waiver of a box
 * that is not empty any more waits for nobody.
 */
export async function pendingOf(project: Project): Promise<Pending[]> {
  const { root } = project;
  const place = placeAtWork(await readState(project));
  const { boxes, strays } = await gateOf(project, place);
  const empty = boxes.filter(({ status }) => status === 'empty');
  const answered = new Set(
    (await readLines(root, '.dummy-proof/rulings.jsonl')).map(({ question }) => question),
  );
  const asked = (await readLines(root, file)) as unknown as Extract<Pending, { id: string }>[];
  const waits = (one: (typeof asked)[number]) => {
    if (!('waiver' in one)) return true;
    const { waiver } = one;
    return (
      samePlace(place, waiver.place) &&
      ('file' in waiver
        ? strays.some((name) => isUnder(name, waiver.file))
        : empty.some(({ id }) => id === waiver.box))
    );
  };
  const left = asked.filter((one) => typeof one.id === 'string' && !answered.has(one.id) && waits(one));
  const { commands } = await agreementOf(project);
  const sheet = await readSheet(root);
  const toAgree = empty.flatMap(({ id: box, expects }): Pending[] => {
    const command = commandFor(expects, sheet);
    if (!command || commands.some((one) => isDeepStrictEqual(one, command))) return [];
    return [{ agreement: { place, box, command } }];
  });
  const toSign: Pending[] = [];
  for (const { id: box, expects } of empty) {
    if (expects.type !== 'signature') continue;
    const files = await Promise.all((expects.of ?? []).map((path) => filesAt(root, [path])));
    // Without its files, there is nothing to sign yet: they are for the agent to write.
    if (files.every((some) => some.length > 0)) toSign.push({ signature: { place, box } });
  }
  return [...left, ...toAgree, ...toSign];
}
