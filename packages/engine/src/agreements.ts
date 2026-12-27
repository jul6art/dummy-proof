import { basename, dirname, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parse } from 'yaml';
import type { Expected } from './expected.ts';
import { alone, follow, isIn, read, write } from './files.ts';
import { isCommand } from './forms.ts';
import { fieldIn } from './identity.ts';
import { type Project, readSheet } from './project.ts';
import { filesAt } from './tree.ts';

/** What the person agreed to for a project, on this machine. */
export interface Agreement {
  /** The mark of the pack it carries. */
  pack?: string;
  /** The commands its files can have run, to the last argument. */
  commands: string[][];
  /** The ones it can have run one time, that the person has just agreed to: see launch.ts. */
  launches: string[][];
  /** The folders and the files out of the project that its agent can read. */
  reads: string[];
}

function readAll(text: string | undefined): Record<string, unknown> {
  try {
    return Object(JSON.parse(text ?? '')) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/**
 * Where the agreements really are: the folder of the app can be behind a link of the person. In the project, they would
 * be some that a repository gives itself: there are none.
 */
export async function agreementsFile({ root, agreements }: Project): Promise<string | undefined> {
  const file = agreements && (await follow(resolve(agreements)));
  return file && !isIn(root, file) ? file : undefined;
}

/** All the agreements of the person, by the folder of each project. */
const agreementsIn = async (file: string): Promise<Record<string, unknown>> =>
  readAll(await read(dirname(file), basename(file)));

/** Without a place to look, or when it cannot be read, there is no agreement. */
export async function agreementOf(project: Project): Promise<Agreement> {
  const { root } = project;
  const file = await agreementsFile(project).catch(() => undefined);
  const all = file ? await agreementsIn(file).catch((): Record<string, unknown> => ({})) : {};
  const found = Object(Object.hasOwn(all, root) ? all[root] : {}) as Record<string, unknown>;
  const { pack, commands, launches, reads } = found;
  return {
    ...(typeof pack === 'string' ? { pack } : {}),
    commands: Array.isArray(commands) ? commands.filter(isCommand) : [],
    launches: Array.isArray(launches) ? launches.filter(isCommand) : [],
    reads: Array.isArray(reads) ? reads.filter((one) => typeof one === 'string') : [],
  };
}

/** Changes what the person agreed to for a project. Says no when there is no place to keep it. */
export async function changeAgreement(
  project: Project,
  change: (before: Agreement) => Agreement,
): Promise<boolean> {
  const file = await agreementsFile(project);
  if (!file) return false;
  // The other projects have theirs in the same file.
  await alone(
    dirname(file),
    async () => {
      const all = { ...(await agreementsIn(file)), [project.root]: change(await agreementOf(project)) };
      await write(dirname(file), basename(file), `${JSON.stringify(all, null, 2)}\n`);
    },
    { path: `${basename(file)}.lock` },
  );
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
