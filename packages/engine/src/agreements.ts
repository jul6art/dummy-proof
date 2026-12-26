import { basename, dirname } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parse } from 'yaml';
import { type Expected, isCommand } from './expected.ts';
import { isIn, read } from './files.ts';
import { type Project, readSheet } from './project.ts';
import { filesAt } from './tree.ts';

/** What the person agreed to for a project, on this machine. */
export interface Agreement {
  /** The mark of the pack it carries. */
  pack?: string;
  /** The commands its files can have run, to the last argument. */
  commands: string[][];
}

function readAll(text: string | undefined): Record<string, unknown> {
  try {
    return Object(JSON.parse(text ?? '')) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** All the agreements of the person, by the folder of each project. */
export const agreementsIn = async (file: string): Promise<Record<string, unknown>> =>
  readAll(await read(dirname(file), basename(file)));

/** Without a place to look, there is no agreement. In the project, it would be one that a repository gives itself. */
export async function agreementOf({ root, agreements }: Project): Promise<Agreement> {
  if (!agreements || isIn(root, agreements)) return { commands: [] };
  const all = await agreementsIn(agreements);
  const { pack, commands } = Object(Object.hasOwn(all, root) ? all[root] : {}) as Record<string, unknown>;
  return {
    ...(typeof pack === 'string' ? { pack } : {}),
    commands: Array.isArray(commands) ? commands.filter(isCommand) : [],
  };
}

const holds = (commands: string[][], command: string[]) =>
  commands.some((one) => isDeepStrictEqual(one, command));

export const isAgreed = async (project: Project, command: string[]): Promise<boolean> =>
  holds((await agreementOf(project)).commands, command);

/** What a box has run, if it runs something: its own command, or the one of the identity sheet. */
export function commandFor(expected: Expected, sheet: Record<string, unknown>): string[] | undefined {
  const own = 'command' in expected ? expected.command : undefined;
  const command = own ?? (expected.type === 'tests' ? Object(sheet.tests).command : undefined);
  return isCommand(command) ? command : undefined;
}

/** The commands the files of the project can have run, that the person has not agreed to. */
export async function commandsToAgree(project: Project): Promise<string[][]> {
  const { root } = project;
  const { commands: agreed } = await agreementOf(project);
  const found: unknown[] = [Object((await readSheet(root)).tests).command];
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
