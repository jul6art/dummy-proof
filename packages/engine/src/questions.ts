import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { agreementOf, commandFor } from './agreements.ts';
import type { Place } from './checklist.ts';
import { samePlace } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone, append, readLines } from './files.ts';
import { boxAtWork, gateOf, log, personFile } from './gate.ts';
import { type Project, readSheet } from './project.ts';
import { type Ruling, rulingsFile, rulingsOf } from './rulings.ts';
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

/** What the person said, and that the agent has not been told: a ruling, or what they decided of a waiver. */
export type Answer = { id: string } & (
  | { ruling: Ruling }
  | { waiver: ({ box: string } | { file: string }) & { reason?: string } }
);

const file = '.dummy-proof/questions.jsonl';
const journal = '.dummy-proof/journal.jsonl';
const longest = 4_000;

export const isText = (value: unknown): value is string =>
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
 * boxes they can sign. A waiver of a box that is not empty any more waits for nobody.
 */
export async function pendingOf(project: Project): Promise<Pending[]> {
  const { root } = project;
  const place = placeAtWork(await readState(project));
  const { boxes, strays } = await gateOf(project, place);
  const empty = boxes.filter(({ status }) => status === 'empty');
  const answered = new Set([
    ...(await readLines(root, rulingsFile)).map(({ question }) => question),
    ...(await readLines(root, personFile)).map(({ request }) => request),
  ]);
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

/** What the person answered and that no message has told the agent yet, the oldest first. */
export async function untold(project: Project): Promise<Answer[]> {
  const { root } = project;
  const told = new Set(
    (await readLines(root, journal)).flatMap(({ event, answers }) =>
      event === 'told' && Array.isArray(answers) ? answers : [],
    ),
  );
  const rulings = (await rulingsOf(project)).map((ruling) => ({
    id: ruling.question,
    at: ruling.at,
    ruling,
  }));
  const waivers = new Map<string, Answer & { at: string }>();
  for (const { act, at, request: id, box, file, reason, asked } of await readLines(root, personFile)) {
    if (typeof id !== 'string') continue;
    const what = box === undefined ? { file: String(asked ?? file) } : { box: String(box) };
    waivers.set(id, {
      id,
      at: String(at),
      waiver: { ...what, ...(act === 'waive' ? { reason: String(reason) } : {}) },
    });
  }
  return [...rulings, ...waivers.values()]
    .filter(({ id }) => !told.has(id))
    .sort((one, other) => (one.at < other.at ? -1 : one.at > other.at ? 1 : 0))
    .map(({ at, ...answer }) => answer);
}

/** Writes that the agent was told these answers, and by which way: they are not told twice. */
export async function noteTold(project: Project, answers: Answer[]): Promise<void> {
  if (answers.length > 0) await log(project, 'told', { answers: answers.map(({ id }) => id) });
}

/** What the plugin writes when the agent ends its turn, and what it writes when it is in one, or asks the person. */
const rest = ['Stop', 'Interrupt', 'SessionStart'];
const busy = ['UserPromptSubmit', 'PermissionRequest', 'SessionEnd'];

/**
 * Whether the agent the app started reads a message, and nothing else. In the middle of a turn it could be asking for a
 * permission: a text and the Enter key would then answer in the place of the person.
 */
export async function isAtRest({ root }: Project): Promise<boolean> {
  const events = await readLines(root, journal);
  const since = events.slice(events.findLastIndex(({ event }) => event === 'session/start') + 1);
  const last = since.findLast(({ event, type, source }) => {
    const name = String(event).replace('session/', '');
    // A conversation that is made shorter starts again in the middle of a turn.
    if (name === 'SessionStart') return source !== 'compact';
    return rest.includes(name) || busy.includes(name) || (name === 'Notification' && type === 'idle_prompt');
  });
  return last !== undefined && !busy.includes(String(last.event).replace('session/', ''));
}
