// How the person is told, away from this computer, that something waits for them. A pack brings the program, and the person
// chooses it: the service that it speaks to is theirs.
import { isCommand } from './forms.ts';
import type { Pack } from './packs.ts';
import type { Project } from './project.ts';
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

const blank = /\{([^{}]*)\}/g;

/** A program that the pack names, and that is given both. */
export const isChannel = (command: unknown): command is string[] => {
  if (!isCommand(command) || command[0]?.includes('{')) return false;
  const names = command.slice(1).flatMap((part) => [...part.matchAll(blank)].map(([, name]) => name));
  return names.includes('text') && names.includes('project') && new Set(names).size === 2;
};

/** Tells the person. It says whether the program did it, and nothing is kept of what it printed. */
export async function tellAway(
  { root }: Pick<Project, 'root'>,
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
  const { exitCode } = await run(root, [program, ...args.map(fill)], { env, minutes: 1, isQuiet: true });
  return exitCode === 0;
}
