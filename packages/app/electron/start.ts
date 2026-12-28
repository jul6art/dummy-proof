// Who starts the app. What a person signs here is theirs because they pressed the button: Chromium can be told to obey another
// program, that would press it in their place.
import type { Language } from './api.ts';

/** What lets another program drive the pages, or puts one of its own in the place of a process of the app. */
export const pilots: string[] = [
  'remote-debugging-port',
  'remote-debugging-pipe',
  'remote-debugging-io-pipes',
  'browser-subprocess-path',
  'gpu-launcher',
  'renderer-cmd-prefix',
  'utility-cmd-prefix',
  'zygote-cmd-prefix',
];

/** The options that the app was started with, and that it does not open with. */
export const pilotsIn = (has: (option: string) => boolean): string[] => pilots.filter(has);

const texts = {
  en: {
    title: 'Dummy-Proof did not open',
    why: (options: string) =>
      `It was started with ${options}: another program could then sign in your place.\n\nOpen it as you open any app, without this.`,
  },
  fr: {
    title: "Dummy-Proof ne s'est pas ouvert",
    why: (options: string) =>
      `Il a été lancé avec ${options} : un autre programme pourrait alors signer à votre place.\n\nOuvrez-le comme n'importe quelle application, sans cela.`,
  },
} satisfies Record<Language, { title: string; why: (options: string) => string }>;

/** Why it did not open, for the person: they may have started it themselves. */
export function notOpened(language: Language, options: string[]): { title: string; why: string } {
  const { title, why } = texts[language];
  return { title, why: why(options.map((one) => `--${one}`).join(', ')) };
}
