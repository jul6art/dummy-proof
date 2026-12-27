// How the person is told, away from this computer, that something waits for them. A pack brings the program, and the person
// chooses it: the service that it speaks to is theirs.
import { homedir } from 'node:os';
import { isCommand } from './forms.ts';
import type { Pack } from './packs.ts';
import { run } from './run.ts';

export interface Channel {
  /** In each language of its pack. */
  label: Record<string, string>;
  /** A program and its arguments. `{project}` is the name of the project, `{text}` a sentence of the app. */
  command: string[];
}
export type Channels = Record<string, Channel>;

/** What the packs bring, the first ones first: a pack can add one, and not change the one of another. */
export const channelsIn = (packs: Pick<Pack, 'channels'>[]): Channels =>
  Object.assign({}, ...[...packs].reverse().map(({ channels }) => channels));

/** What runs a text that it is given, and the options that give it one. */
const interpreters =
  /(^|[\\/])((ba|z|da|k|fi|c|tc)?sh|cmd|powershell|pwsh|node|deno|bun|python[\d.]*|ruby|perl|php|osascript)(\.exe)?$/i;
/** After such an option, these ones run all that follows. */
const joiners = /(^|[\\/])(cmd|powershell|pwsh)(\.exe)?$/i;
const reads = /^(-\w*[cer]|--(eval|print|command)|\/[ck]|-(encoded)?command)$/i;

/** Whether a blank would be a part of a program, and not one of its arguments. */
const isRead = (command: string[]): boolean =>
  command.some((part) => interpreters.test(part)) &&
  command.some((part, i) => {
    const before = command.slice(0, i);
    const isJoined = command.some((one) => joiners.test(one)) && before.some((one) => reads.test(one));
    return part.includes('{') && (isJoined || reads.test(before.at(-1) ?? ''));
  });

const blank = /\{([^{}]*)\}/g;

/** A program that the pack names, and that is given both. */
export const isChannel = (command: unknown): command is string[] => {
  if (!isCommand(command) || command[0]?.includes('{') || isRead(command)) return false;
  const names = command.slice(1).flatMap((part) => [...part.matchAll(blank)].map(([, name]) => name));
  return names.includes('text') && names.includes('project') && new Set(names).size === 2;
};

/** Tells the person. It says whether the program did it, and nothing is kept of what it printed. */
export async function tellAway(
  command: string[],
  said: { project: string; text: string },
  env: NodeJS.ProcessEnv,
): Promise<boolean> {
  // In one pass: a name that looks like a blank is only a name. And at the start of an argument, it is no option.
  const fill = (part: string) =>
    part.replace(blank, (_, name, at) => {
      const words = name === 'project' ? said.project : said.text;
      return at === 0 ? words.replace(/^-+/, '') : words;
    });
  const [program = '', ...args] = command;
  // Out of the project: its own settings could send the program somewhere else.
  const { exitCode } = await run(homedir(), [program, ...args.map(fill)], { env, minutes: 1, isQuiet: true });
  return exitCode === 0;
}
