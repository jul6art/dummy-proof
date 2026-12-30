import { isDeepStrictEqual } from 'node:util';
import type { Asked, ChannelChosen, Language } from './api.ts';
import { OwnByProject } from './own-file.ts';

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
export class Phones extends OwnByProject<ChannelChosen> {
  constructor(file: string) {
    super(file, 'channels', (said) => {
      try {
        return checkChannel(said);
      } catch {
        return undefined;
      }
    });
  }

  choose(path: string, chosen: ChannelChosen | undefined): void {
    if (!isDeepStrictEqual(this.of(path), chosen)) this.keep(path, chosen);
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

/** How many things wait for the person, that they can do now. Where nobody is waited for, only what stops is counted. */
export function countOf({ waiting, isToAgree, isToStart, ...asked }: Asked): number {
  const stops = waiting.filter((one) => 'waiver' in one || one.isLeftToThem).length;
  const always = Number(!!isToAgree) + Number(!!isToStart);
  if (asked.goesAlone) return stops + always;
  const { toSign, toChoose, toAccept, toChange, toKeep = 0, toSee, toDeliver, toStart, stageToSign } = asked;
  const one = [toSee, toDeliver, toStart, stageToSign].filter(Boolean).length;
  return waiting.length + toSign.length + toChoose + toAccept + toChange + toKeep + one + always;
}

export const isTheirs = (asked: Asked): boolean => countOf(asked) > 0;
