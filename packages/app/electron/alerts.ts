import { type Signal, signals } from '@dummy-proof/engine';
import type { Alerts, Language } from './api.ts';
import { readJson } from './files.ts';

/** The first time, each event has its sound. */
export const usualAlerts: Alerts = {
  sounds: true,
  volume: 60,
  events: { done: true, turn: true, waits: true, blocked: true },
  notices: true,
};

const fields = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? { ...value } : {};
const isVolume = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 100;
const boolean = (value: unknown, usual: boolean) => (typeof value === 'boolean' ? value : usual);

/** Reads what it can of the file: a damaged one keeps nothing from starting. */
export function readAlerts(file: string): Alerts {
  const { sounds, volume, events, notices } = fields(readJson(file));
  const said = fields(events);
  return {
    sounds: boolean(sounds, usualAlerts.sounds),
    volume: isVolume(volume) ? volume : usualAlerts.volume,
    events: Object.fromEntries(signals.map((one) => [one, boolean(said[one], true)])) as Alerts['events'],
    notices: boolean(notices, usualAlerts.notices),
  };
}

/** Accepts exactly that: the interface is not a trusted source. */
export function checkAlerts(value: unknown): Alerts {
  const { sounds, volume, events, notices, ...others } = fields(value);
  const { done, turn, waits, blocked, ...more } = fields(events);
  const switches = [sounds, notices, done, turn, waits, blocked];
  const isWrong = Object.keys(others).length + Object.keys(more).length > 0;
  if (isWrong || !isVolume(volume) || !switches.every((one) => typeof one === 'boolean'))
    throw new Error('Not alerts');
  return { sounds, volume, events: { done, turn, waits, blocked }, notices } as Alerts;
}

const texts: Record<Language, Partial<Record<Signal, string>>> = {
  en: { waits: 'The agent is waiting for an answer.', blocked: 'The agent is blocked.' },
  fr: { waits: "L'agent attend une réponse.", blocked: "L'agent est bloqué." },
};

/** What the system shows when the app is not in front: a project and a sentence of ours, never a word of what is said. */
export function noticeOf(
  language: Language,
  signal: Signal,
  name: string,
): { title: string; body: string; silent: true } | undefined {
  const body = texts[language][signal];
  // The app has its own sounds, that the person can turn off.
  return body ? { title: name, body, silent: true } : undefined;
}
