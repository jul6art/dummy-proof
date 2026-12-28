// A project is read again at each change, and each part of what is shown needs the same files of it, and the same answers of
// git. What was read is kept for the time of one reading, and never on the disk.
import { AsyncLocalStorage } from 'node:async_hooks';

type Reading = Map<string, Promise<unknown>>;
const atWork = new AsyncLocalStorage<Reading>();

/** Reads a project with one answer by question. They are forgotten at the end. Nothing is to be written meanwhile. */
export const inOneReading = <T>(read: () => Promise<T>): Promise<T> =>
  atWork.getStore() ? read() : atWork.run(new Map(), read);

/** The answer to a question, that the reading at work can have already. */
export function once<T>(question: unknown[], ask: () => Promise<T>): Promise<T> {
  const known = atWork.getStore();
  if (!known) return ask();
  const name = JSON.stringify(question);
  const answer = (known.get(name) as Promise<T> | undefined) ?? ask();
  known.set(name, answer);
  // One that has failed is asked again: what was in the way for an instant can be gone.
  answer.catch(() => known.get(name) === answer && known.delete(name));
  return answer;
}

/** The last reading of each project that others can join, by its folder. */
const open = new Map<string, Reading>();
/** Past it, in milliseconds, nobody joins one: what changes without a word is seen by the next one. */
const joined = 500;

/**
 * The same for several readers that come for one change: they share one reading. It is for what is shown, that is read again
 * at the next change. What decides, like a signature, reads by itself, and so does what the person asks for at this instant.
 */
export function inSharedReading<T>(root: string, read: () => Promise<T>): Promise<T> {
  let its = open.get(root);
  if (!its) {
    const mine: Reading = new Map();
    its = mine;
    open.set(root, mine);
    setTimeout(() => {
      if (open.get(root) === mine) open.delete(root);
    }, joined).unref();
  }
  return atWork.run(its, read);
}

/** Something has changed there: who comes now reads it again. */
export const hasChanged = (root: string): void => void open.delete(root);
