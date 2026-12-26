import { readLines } from './files.ts';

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
}

export const rulingsFile = '.dummy-proof/rulings.jsonl';

/** The rulings of a project, the oldest first. */
export async function rulingsOf({ root }: { root: string }): Promise<Ruling[]> {
  const lines = (await readLines(root, rulingsFile)) as unknown as Ruling[];
  return lines.filter(
    ({ id, at, by, question, text, answer }) =>
      /^R-\d{1,9}$/.test(id) && [at, by, question, text, answer].every((one) => typeof one === 'string'),
  );
}

/** Whether a text names a ruling: `R-1` is not in `R-12`. */
export const names = (text: string, id: string): boolean => new RegExp(`(?<![\\w-])${id}(?!\\d)`).test(text);
