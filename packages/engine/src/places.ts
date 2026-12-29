// The words that the person has on their screen for what waits for them. The app writes them, in its language: the agent then
// names the button that is there, and guesses none.
import { readFile } from 'node:fs/promises';
import type { Pending } from './questions.ts';

/** What can wait for the person, one button for each. `stage` is the stage itself, `end` the last one, and `sheet` what is usual. */
export const waitings = [
  'question',
  'waiver',
  'agreement',
  'signature',
  'kit',
  'mockups',
  'records',
  'delivery',
  'change',
  'small',
  'rule',
  'screens',
  'stage',
  'end',
  'sheet',
  'defect',
  'without',
] as const;
export type WaitingFor = (typeof waitings)[number];

/** The file of the app that keeps them, beside what the person agreed to. */
export const placesFile = 'places.json';

export interface Places {
  /** The name of the tab where all of this is. */
  tab: string;
  /** `{n}`, in the one of a stage, is the next one. */
  buttons: Record<WaitingFor, string>;
}

/** By hand there is no app, and no button. */
export async function placesAt(file: string | undefined): Promise<Places | undefined> {
  try {
    const { tab, buttons } = Object(file && JSON.parse(await readFile(file, 'utf8'))) as Partial<Places>;
    const isWhole = waitings.every((one) => typeof Object(buttons)[one] === 'string');
    return typeof tab === 'string' && isWhole ? { tab, buttons: buttons as Places['buttons'] } : undefined;
  } catch {
    return undefined;
  }
}

/** The button of a stage that is ready, as it is on their screen. */
export const buttonOfStage = ({ buttons }: Places, stage: number): string =>
  stage < 7 ? buttons.stage.replace('{n}', String(stage + 1)) : buttons.end;

/** Which one of them a thing that waits is. */
export const waitingOf = (one: Pending): WaitingFor => waitings.find((name) => name in one) ?? 'question';
