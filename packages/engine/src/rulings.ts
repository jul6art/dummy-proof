import { isTopic, type Topic } from './expected.ts';
import { readLines } from './files.ts';
import { saidIn } from './signed.ts';

/** What the person decided when the agent asked. The documents name it by its id, where it applies. */
export interface Ruling {
  /** `R-12`: a number that can be counted from. */
  id: string;
  at: string;
  by: string;
  /** The id of the question. */
  question: string;
  text: string;
  answer: string;
  about?: Topic;
  /** The field of the identity sheet that it filled. */
  field?: string;
}

/** Whether a document has to name it. A field is in the sheet, and the list of what is drawn is read from the ruling itself. */
export const isToWrite = ({ field, about }: Pick<Ruling, 'field' | 'about'>): boolean =>
  field === undefined && about !== 'mockups';

export const rulingsFile = '.dummy-proof/rulings.jsonl';
/** What the agent asked: questions, and waivers. */
export const askedFile = '.dummy-proof/questions.jsonl';

/** The rulings of a project, the oldest first. */
export async function rulingsOf({ root }: { root: string }): Promise<Ruling[]> {
  const lines = (await saidIn(root, rulingsFile)) as unknown as Ruling[];
  return lines.filter(
    ({ id, at, by, question, text, answer, about, field }) =>
      /^R-\d{1,9}$/.test(id) &&
      [at, by, question, text, answer].every((one) => typeof one === 'string') &&
      (about === undefined || isTopic(about)) &&
      (field === undefined || typeof field === 'string'),
  );
}

/** How many questions of the agent have no ruling. */
export async function questionsLeft(root: string): Promise<number> {
  const ruled = new Set((await rulingsOf({ root })).map(({ question }) => question));
  return (await readLines(root, askedFile)).filter(
    ({ id, question }) => typeof id === 'string' && question !== undefined && !ruled.has(id),
  ).length;
}

/** Whether a text names a ruling: `R-1` is not in `R-12`. */
export const names = (text: string, id: string): boolean => new RegExp(`(?<![\\w-])${id}(?!\\d)`).test(text);
