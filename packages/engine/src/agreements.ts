import { basename, dirname, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parse } from 'yaml';
import type { Expected } from './expected.ts';
import { alone, follow, isIn, read, write } from './files.ts';
import { isCommand } from './forms.ts';
import { fieldIn } from './identity.ts';
import { type Project, readSheet } from './project.ts';
import { canSign, isListOfApp, isWatched, keyInUse, nameHere, signList } from './signed.ts';
import { filesAt } from './tree.ts';

/** What the person agreed to for a project, on this machine. */
export interface Agreement {
  /** The mark of the pack it carries. */
  pack?: string;
  /** The commands its files can have run, to the last argument. */
  commands: string[][];
  /** The one it can have run one time, that the person has just agreed to: see launch.ts. */
  launch?: Agreed;
  /** The folders and the files out of the project that its agent can read. */
  reads: string[];
}

/** A deployment that the agent asked for. */
export interface Launch {
  box: string;
  command: string[];
  /** When it was asked: the person agrees to this one. */
  at: string;
}

/** The same, once the person has said yes: for the code that was there. */
export interface Agreed extends Launch {
  tree: string;
}

/**
 * All the agreements of the person, by the folder of each project. A program can write in this file: the app signs the whole
 * list, with its rank, so nobody adds to it, gives one project what was said of another, or takes the list back unseen.
 */
interface Listed {
  n: number;
  projects: Record<string, unknown>;
}
const listName = 'agreements';
const none: Listed = { n: 0, projects: {} };

/** The last list that this program has seen, for the key it looks for: an older one, put back meanwhile, is not read. */
const last = new Map<string, Listed>();
const nameOf = (file: string): string => `${keyInUse()} ${file}`;

function readAll(text: string | undefined): Listed {
  try {
    const list = Object(JSON.parse(text ?? '')) as Partial<Listed>;
    const { n, projects } = list;
    const isList = typeof n === 'number' && typeof projects === 'object' && projects !== null;
    return isList && isListOfApp(list, listName) ? { n, projects } : none;
  } catch {
    return none;
  }
}

/**
 * Where the agreements really are: the folder of the app can be behind a link of the person. In the project, they would
 * be some that a repository gives itself: there are none.
 */
export async function agreementsFile({ root, agreements }: Project): Promise<string | undefined> {
  const file = agreements && (await follow(resolve(agreements), [agreements]));
  return file && !isIn(root, file) ? file : undefined;
}

const written = async (file: string): Promise<Listed> =>
  readAll(await read(dirname(file), basename(file)).catch(() => undefined));

/** The agreements as far as this program knows them. By hand, they are what is in the file. */
async function agreementsIn(file: string): Promise<Listed> {
  const found = await written(file);
  if (!isWatched()) return found;
  // What was seen while the file was read is there too.
  const known = last.get(nameOf(file));
  const now = known && known.n >= found.n ? known : found;
  last.set(nameOf(file), now);
  return now;
}

const writeAll = (file: string, list: Listed): Promise<void> =>
  write(dirname(file), basename(file), `${JSON.stringify(signList(list, listName), null, 2)}\n`);

/** The other projects have theirs in the same file. */
const oneByOne = <T>(file: string, work: () => Promise<T>): Promise<T> =>
  alone(dirname(file), work, { path: `${basename(file)}.lock` });

/**
 * Has the app remember what is agreed to, from its start, and write it again when another program has changed the file since.
 * The plugin reads this file at each call.
 */
export async function keepAgreements(path: string): Promise<void> {
  const file = await follow(resolve(path), [path]);
  if (!file || !canSign()) return;
  const { n } = await agreementsIn(file);
  if (n === 0) return;
  // What is there already is not written again.
  await oneByOne(file, async () => writeAll(file, await agreementsIn(file)));
}

const isLaunch = (value: unknown): value is Agreed => {
  const { box, command, at, tree } = Object(value) as Partial<Agreed>;
  return typeof box === 'string' && isCommand(command) && typeof at === 'string' && typeof tree === 'string';
};

/** Without a place to look, or when it cannot be read, there is no agreement. */
export async function agreementOf(project: Project): Promise<Agreement> {
  const { root } = project;
  const file = await agreementsFile(project).catch(() => undefined);
  const { projects } = file ? await agreementsIn(file) : none;
  const found = Object(Object.hasOwn(projects, root) ? projects[root] : {}) as Record<string, unknown>;
  // Another project has taken its place in this folder since.
  const isOther = isWatched() && found.project !== undefined && found.project !== (await nameHere(root));
  const { pack, commands, launch, reads } = isOther ? {} : found;
  return {
    ...(typeof pack === 'string' ? { pack } : {}),
    commands: Array.isArray(commands) ? commands.filter(isCommand) : [],
    ...(isLaunch(launch) ? { launch } : {}),
    reads: Array.isArray(reads) ? reads.filter((one) => typeof one === 'string') : [],
  };
}

/** Changes what the person agreed to for a project. Says no when there is no place to keep it, or when it is not the app. */
export async function changeAgreement(
  project: Project,
  change: (before: Agreement) => Agreement,
): Promise<boolean> {
  const file = await agreementsFile(project);
  if (!file || (isWatched() && !canSign())) return false;
  const { root } = project;
  await oneByOne(file, async () => {
    const [before, name] = [await agreementOf(project), await nameHere(root)];
    const { n, projects } = await agreementsIn(file);
    const its = { ...(name === undefined ? {} : { project: name }), ...change(before) };
    const list = { n: n + 1, projects: { ...projects, [root]: its } };
    await writeAll(file, list);
    if (isWatched()) last.set(nameOf(file), list);
  });
  return true;
}

export const holds = (commands: string[][], command: string[]): boolean =>
  commands.some((one) => isDeepStrictEqual(one, command));

export const isAgreed = async (project: Project, command: string[]): Promise<boolean> =>
  holds((await agreementOf(project)).commands, command);

/** What a box has run, if it runs something: its own command, or the one of the identity sheet. */
export function commandFor(expected: Expected, sheet: Record<string, unknown>): string[] | undefined {
  const own = 'command' in expected ? expected.command : undefined;
  // The tests of the batches run at the breakdown, then when each one starts and when it is done.
  const isOfTests =
    expected.type === 'tests' ||
    expected.type === 'coverage' ||
    expected.type === 'acceptance' ||
    (expected.type === 'breakdown' && expected.holds === 'tests');
  const command = own ?? (isOfTests ? Object(sheet.tests).command : undefined);
  return isCommand(command) ? command : undefined;
}

/** The commands the files of the project can have run, that the person has not agreed to. A deployment is asked each time. */
export async function commandsToAgree(project: Project): Promise<string[][]> {
  const { root } = project;
  const { commands: agreed } = await agreementOf(project);
  const sheet = await readSheet(root);
  const online = (['siteCheck', 'variablesCheck'] as const).map((one) => fieldIn(sheet, one));
  const found: unknown[] = [Object(sheet.tests).command, ...online];
  for (const path of await filesAt(root, ['.dummy-proof/stages', '.dummy-proof/batches'])) {
    if (!path.endsWith('.yaml')) continue;
    try {
      const { boxes } = Object(parse((await read(root, path)) ?? ''));
      if (Array.isArray(boxes)) found.push(...boxes.map((box) => Object(Object(box).expects).command));
    } catch {
      // A checklist that cannot be read has nothing run.
    }
  }
  const all: string[][] = [];
  for (const command of found.filter(isCommand)) {
    if (!holds(agreed, command) && !holds(all, command)) all.push(command);
  }
  return all;
}
