import { isTopic, type Topic } from './expected.ts';
import { readLines } from './files.ts';
import { saidIn } from './signed.ts';

/** What the person decided when the agent asked. The documents name it by its id, where it applies. */
export interface Ruling {
  /** `R-12`: a number that can be counted from. */
  id: string;
  at: string;
  /** The person, or the app when it went on with what the agent recommends: `isTaken` says which. */
  by: string;
  /** The id of the question. */
  question: string;
  text: string;
  answer: string;
  about?: Topic;
  /** The field of the identity sheet that it filled. */
  field?: string;
  /** What was asked, a field or `mockups`, when their words are no value of it: it is still empty, and the agent reads them. */
  wordsFor?: string;
  /** The one before it, that says nothing any more: they answered something else than what was taken, or than they had. */
  replaces?: string;
}

/** Who writes what a project goes on with when the person has said nothing. It is never in their name. */
export const theApp = 'the app';
export const thePerson = 'the person';
export type Giver = typeof theApp | typeof thePerson;
/** Whether nobody answered: the app went on with what the agent would take. */
export const isTaken = ({ by }: { by?: unknown }): boolean => by === theApp;

/** Whether a document has to name it. A field is in the sheet, and the list of what is drawn is read from the ruling itself. */
export const isToWrite = ({ field, about }: Pick<Ruling, 'field' | 'about'>): boolean =>
  field === undefined && about !== 'mockups';

export const rulingsFile = '.dummy-proof/rulings.jsonl';
/** What the agent asked: questions, and waivers. */
export const askedFile = '.dummy-proof/questions.jsonl';

/** The rulings of a project, the oldest first. */
export async function rulingsOf({ root }: { root: string }): Promise<Ruling[]> {
  const lines = (await saidIn(root, rulingsFile)) as unknown as Ruling[];
  const good = lines.filter(
    ({ id, at, by, question, text, answer, about, field }) =>
      /^R-\d{1,9}$/.test(id) &&
      [at, by, question, text, answer].every((one) => typeof one === 'string') &&
      (about === undefined || isTopic(about)) &&
      (field === undefined || typeof field === 'string'),
  );
  // Said again under its id, it is the same one, that the person confirmed.
  const all = new Map(good.map((one) => [one.id, one]));
  for (const { replaces } of good) if (replaces !== undefined) all.delete(replaces);
  return [...all.values()];
}

const areTexts = (all: unknown): boolean => Array.isArray(all) && all.every((one) => typeof one === 'string');

/** Whether a line of the agent is whole: what is not would wait for a word that nobody could give. */
function isWhole({ id, question, waiver }: Record<string, unknown>): boolean {
  if (typeof id !== 'string') return false;
  if (question) {
    const { text, why, options, recommended, points } = question as Record<string, unknown>;
    const { batch, ids, leave } = Object(points) as Record<string, unknown>;
    return (
      areTexts([text, why, recommended]) &&
      areTexts(options) &&
      (points === undefined || (areTexts([batch, leave]) && areTexts(ids)))
    );
  }
  const { place, box, file, files, why } = Object(waiver) as Record<string, unknown>;
  const isOfFile = typeof file === 'string' && Boolean(files) && areTexts(Object.values(Object(files)));
  const { stage, batch } = Object(place) as Record<string, unknown>;
  const isPlace = typeof stage === 'number' || typeof batch === 'string';
  return isPlace && areTexts([why]) && (areTexts([box]) || isOfFile);
}

/** What the agent asked of the person, the oldest first. */
export const askedIn = async (root: string): Promise<Record<string, unknown>[]> =>
  (await readLines(root, askedFile)).filter(isWhole);

/** How many questions of the agent have no ruling. */
export async function questionsLeft(root: string): Promise<number> {
  const ruled = new Set((await rulingsOf({ root })).map(({ question }) => question));
  return (await askedIn(root)).filter(({ id, question }) => question && !ruled.has(String(id))).length;
}

/** Whether a text names a ruling: `R-1` is not in `R-12`. */
export const names = (text: string, id: string): boolean => new RegExp(`(?<![\\w-])${id}(?!\\d)`).test(text);
