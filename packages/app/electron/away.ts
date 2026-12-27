import { isDeepStrictEqual } from 'node:util';
import type { Asked, ChannelChosen, Language } from './api.ts';
import { readJson, writeJson } from './files.ts';

const isTexts = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((one) => typeof one === 'string');

/** Accepts exactly that: the interface is not a trusted source. */
export function checkChannel(message: unknown): ChannelChosen {
  const { id, command, ...others } = Object(message) as Record<string, unknown>;
  if (typeof id !== 'string' || !isTexts(command) || Object.keys(others).length > 0)
    throw new Error('Not a channel');
  return { id, command };
}

/**
 * The program that tells the person, for each project, as they read it when they chose it. In a file of the app: written in
 * a project, anybody could choose it.
 */
export class Phones {
  private readonly file: string;

  constructor(file: string) {
    this.file = file;
  }

  private all(): Record<string, unknown> {
    return { ...Object(readJson(this.file)) };
  }

  of(path: string): ChannelChosen | undefined {
    try {
      return checkChannel(this.all()[path]);
    } catch {
      return undefined;
    }
  }

  choose(path: string, chosen: ChannelChosen | undefined): void {
    if (isDeepStrictEqual(this.of(path), chosen)) return;
    const { [path]: _, ...others } = this.all();
    writeJson(this.file, chosen ? { ...others, [path]: chosen } : others);
  }
}

const texts = {
  en: {
    one: 'The agent is waiting for an answer: 1 question in the queue.',
    many: (count: number) => `The agent is waiting for an answer: ${count} questions in the queue.`,
    other: 'The agent is waiting for you.',
  },
  fr: {
    one: "L'agent attend une réponse : 1 question dans la file.",
    many: (count: number) => `L'agent attend une réponse : ${count} questions dans la file.`,
    other: "L'agent vous attend.",
  },
};

/** All that leaves this computer with the name of the project: a sentence of ours, never a word of what is asked. */
export function awayText(language: Language, questions: number): string {
  const { one, many, other } = texts[language];
  if (questions === 0) return other;
  return questions === 1 ? one : many(questions);
}

/** Whether something waits for the person, that they can do now. */
export const isTheirs = ({ toChoose, toAccept, toChange, ...asked }: Asked): boolean =>
  asked.waiting.length + asked.toSign.length + toChoose + toAccept + toChange + (asked.toKeep ?? 0) > 0 ||
  !!asked.toSee ||
  !!asked.toDeliver ||
  !!asked.isToStart ||
  !!asked.isToAgree;
