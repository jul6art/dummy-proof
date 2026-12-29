import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { parseDocument } from 'yaml';
import { agreementOf, changeAgreement } from './agreements.ts';
import { EngineError } from './errors.ts';
import { alone, follow, isIn, leadsIn, read, under, write } from './files.ts';
import { log } from './gate.ts';
import { type Project, readSheet, sheet } from './project.ts';
import { rulingsOf } from './rulings.ts';
import { isSecretFile } from './secrets.ts';
import { readState, stages } from './state.ts';

const longest = 1024 * 1024;

/** What the person opens something for: their own rules, or a project to take after. */
export type ReadingFor = 'rules' | 'model';

/** A folder or a file out of the project, that its identity sheet names. */
export interface Reading {
  /** Its place from the project: the whole path would carry the name of the person. */
  path: string;
  as: ReadingFor;
  /** `waits`: the sheet came with it, and nobody opened it on this machine. `gone`: there is nothing there any more. */
  state: 'open' | 'waits' | 'gone';
}

const isReading = (value: unknown): value is Pick<Reading, 'path' | 'as'> => {
  const { path, as } = Object(value) as Record<string, unknown>;
  return typeof path === 'string' && path !== '' && (as === 'rules' || as === 'model');
};

/** Its place from the project, the same whatever the system. */
const nameFrom = (root: string, path: string): string => relative(root, path).split(sep).join('/');

/**
 * What the identity sheet says the agent reads out of the project. The sheet can come with a repository, and then opens
 * nothing: only what the person opened here is open. The rest is not even looked for.
 */
export async function readingsOf(project: Project): Promise<Reading[]> {
  const { root } = project;
  const [{ reads }, agreement] = await Promise.all([readSheet(root), agreementOf(project)]);
  const named = Array.isArray(reads) ? reads.filter(isReading) : [];
  return Promise.all(
    named.map(async ({ path, as }): Promise<Reading> => {
      const real = resolve(root, path);
      if (!agreement.reads.includes(real)) return { path, as, state: 'waits' };
      // Moved since behind a link, it is something else.
      const isThere = (await realpath(real).catch(() => undefined)) === real;
      return { path, as, state: isThere ? 'open' : 'gone' };
    }),
  );
}

/** Where the open ones really are. */
async function openedIn(project: Project): Promise<string[]> {
  const readings = await readingsOf(project);
  return readings.filter(({ state }) => state === 'open').map(({ path }) => resolve(project.root, path));
}

const mostFiles = 400;
const mostFolders = 5_000;

/** The files under a folder, the nearest first. Not behind a link, nor in what its own git leaves out. */
async function namesIn(folder: string): Promise<{ found: string[]; isCut: boolean }> {
  const ignored = (await readFile(join(folder, '.gitignore'), 'utf8').catch(() => '')).split('\n');
  // Its plain names are enough: what is built, and what is installed.
  const skipped = new Set(['.git', ...ignored.map((one) => one.trim().replace(/^\/|\/$/g, ''))]);
  const [found, folders]: [string[], string[]] = [[], ['']];
  let isCut = false;
  for (const under of folders) {
    const entries = await readdir(join(folder, under), { withFileTypes: true }).catch(() => []);
    for (const entry of entries.sort((one, other) => (one.name < other.name ? -1 : 1))) {
      const path = under + entry.name;
      if (skipped.has(entry.name) || skipped.has(path)) continue;
      if (entry.isDirectory()) {
        if (folders.length < mostFolders) folders.push(`${path}/`);
        else isCut = true;
      }
      if (entry.isFile() && !isSecretFile(path)) found.push(path);
    }
  }
  return { found, isCut };
}

/**
 * What the person opened, with the names of its files: a command that looks for them would ask the person each time.
 * `left`: how many are not named. `isCut`: there are more folders than the ones that were looked into.
 */
export async function filesOpened(
  project: Project,
): Promise<(Omit<Reading, 'state'> & { files: string[]; left: number; isCut?: true })[]> {
  const open = (await readingsOf(project)).filter(({ state }) => state === 'open');
  return Promise.all(
    open.map(async ({ path, as }) => {
      const { found, isCut } = await namesIn(resolve(project.root, path));
      const left = Math.max(0, found.length - mostFiles);
      return { path, as, files: found.slice(0, mostFiles), left, ...(isCut ? { isCut } : {}) };
    }),
  );
}

/** Where a path leads out of the project, in what the person opened. */
async function openedAt(project: Project, path: string): Promise<string | undefined> {
  const opened = await openedIn(project);
  const real = await follow(resolve(project.root, path), [project.root, ...opened]);
  if (!real || (await leadsIn(project.root, real))) return undefined;
  for (const open of opened) if (await leadsIn(open, real)) return real;
  return undefined;
}

/** Whether the person opened this to the agent, out of the project. */
export const isOpened = async (project: Project, path: string): Promise<boolean> =>
  (await openedAt(project, path)) !== undefined;

/**
 * Why the agent cannot read there, or nothing when it can: in the project, in what the person opened, and in the
 * folders it is given, which are its own.
 */
export async function refusalToRead(
  project: Project,
  path: string,
  given: string[] = [],
): Promise<string | undefined> {
  const { root } = project;
  const real = await follow(resolve(root, path), [root, ...given]);
  for (const folder of [root, ...given]) {
    const open = await follow(folder, [folder]);
    if (real && open && (await leadsIn(open, real))) return undefined;
  }
  const opened = await openedAt(project, path);
  if (opened !== undefined) {
    // Named there, or by the link that leads to it.
    if (!isSecretFile(path) && !isSecretFile(opened)) return undefined;
    return `"${path}" is a file that keeps keys, and nobody opened it to you for that. Go on without what it says.`;
  }
  const { stage } = await readState(project);
  return (
    `"${path}" is out of the project. At every stage, and this is the stage ${stage}, ${stages[stage]}, you read the ` +
    'project and what the person opened to you. They open a folder or a file in the app: ask them with the tool "ask".'
  );
}

/** Checks what the agent says it took something from: a file it can read, at a line that is there, or a ruling. */
export async function checkSource(project: Project, source: unknown): Promise<void> {
  const wrong = (why: string) => new EngineError('damaged', `${why}: ${JSON.stringify(source)}`);
  if (typeof source !== 'string' || !source.trim()) throw wrong('Not the name of a source');
  if (/^R-\d+$/.test(source)) {
    if ((await rulingsOf(project)).some(({ id }) => id === source)) return;
    throw wrong('No ruling has this id');
  }
  const [, path = '', line] = /^(.+?)(?::(\d+))?$/.exec(source) ?? [];
  const refused = await refusalToRead(project, path);
  if (refused) throw new EngineError('outside', refused);
  const real = resolve(project.root, path);
  const found = await stat(real).catch(() => undefined);
  if (!found?.isFile() || found.size > longest) throw wrong('No such text to have read this in');
  if (line === undefined) return;
  const count = (await readFile(real, 'utf8')).replace(/\r?\n$/, '').split('\n').length;
  if (Number(line) < 1 || Number(line) > count) throw wrong(`This file has ${count} lines`);
}

/** Writes the list of the identity sheet again. The rest of it, and the comments, stay as they are. */
async function change(project: Project, change: (before: Reading[]) => object[]): Promise<void> {
  const { root } = project;
  await alone(root, async () => {
    const document = parseDocument((await read(root, sheet)) ?? '');
    if (document.errors.length > 0) throw new EngineError('damaged', `Not an identity sheet: ${sheet}`);
    document.set('reads', document.createNode(change(await readingsOf(project))));
    await write(root, sheet, document.toString({ lineWidth: 0 }));
    await log(project, 'identity', { fields: ['reads'] });
  });
}

const asWritten = ({ path, as }: Pick<Reading, 'path' | 'as'>) => ({ path, as });

/**
 * Whether it is where programs keep what is theirs, in the home folder of the person: their sign-in, and all that was
 * said to them about other projects. A document there can be the rules of the person: it is opened alone, by its name.
 */
export async function isOfPrograms(path: string, isFolder: boolean): Promise<boolean> {
  const home = await realpath(homedir()).catch(homedir);
  const name = nameFrom(home, await under(home, path));
  const isTheirs =
    /^\.(?!\.(\/|$))/.test(name) ||
    /^AppData(\/(?!Local\/Temp\/)|$)/i.test(name) ||
    /^Library(\/(?!(Mobile Documents|CloudStorage)\/)|$)/.test(name);
  return isTheirs && (isFolder || !/\/.+\.(md|mdc|markdown|txt)$/i.test(name));
}

/** Lets the agent read a folder, or a file, that the person chose out of the project. */
export async function openReading(project: Project, chosen: string, as: ReadingFor): Promise<void> {
  const { root } = project;
  const real = await realpath(resolve(root, chosen)).catch(() => undefined);
  const found = real ? await stat(real) : undefined;
  if (!real || !(found?.isDirectory() || found?.isFile()))
    throw new EngineError('unknown', `Nothing to read here: ${chosen}`);
  if (await leadsIn(root, real))
    throw new EngineError('exists', 'The agent reads all of the project already');
  // With all that the person has, there would be their keys, and the sign-in of the agent.
  const home = await realpath(homedir()).catch(homedir);
  if (isIn(real, home) || isIn(real, `/System/Volumes/Data${home}`) || (await leadsIn(real, home)))
    throw new EngineError('outside', 'This folder holds everything the person has');
  // By the name they chose, or by the place it leads to.
  for (const path of [real, resolve(root, chosen)])
    if (await isOfPrograms(path, found.isDirectory()))
      throw new EngineError('outside', 'This is where programs keep what is theirs');
  if (isSecretFile(real)) throw new EngineError('secret', 'This is a file that keeps keys');
  const agreed = await changeAgreement(project, ({ reads, ...rest }) => ({
    ...rest,
    reads: [...new Set([...reads, real])],
  }));
  if (!agreed) throw new EngineError('unknown', 'There is no place to keep what the person opens');
  const path = nameFrom(root, real);
  await change(project, (before) => [
    ...before.filter((one) => one.path !== path).map(asWritten),
    { path, as },
  ]);
}

/** Closes it again, by the name the sheet gives it. It can be gone, or never have been opened here. */
export async function closeReading(project: Project, path: string): Promise<void> {
  const real = resolve(project.root, path);
  await changeAgreement(project, ({ reads, ...rest }) => ({
    ...rest,
    reads: reads.filter((one) => one !== real),
  }));
  await change(project, (before) => before.filter((one) => one.path !== path).map(asWritten));
}
