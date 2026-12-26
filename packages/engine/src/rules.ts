import { resolve, sep } from 'node:path';
import { EngineError } from './errors.ts';
import type { Project } from './project.ts';
import { readState } from './state.ts';
import { nameOf } from './tree.ts';

const kept =
  '.dummy-proof/ belongs to the engine: neither a tool nor a command of the agent touches it. ' +
  'Read the state of the project with the tool "state", and prove a box with the tool "prove".';

/**
 * Why the agent cannot write this file now, or nothing when it can. A path out of the project is not the business of
 * the engine: the agent has the permissions the person gave it.
 */
export async function refusalToWrite(project: Project, path: string): Promise<string | undefined> {
  let name: string;
  try {
    name = await nameOf(project.root, path);
  } catch (error) {
    if (!(error instanceof EngineError)) throw error;
    const isHere = typeof path === 'string' && resolve(project.root, path).startsWith(project.root + sep);
    return isHere ? `"${path}" leads out of the project by a link: nothing is written there.` : undefined;
  }
  // Two spellings of one folder, where the system does not tell capitals apart.
  const first = name.split('/')[0]?.toLowerCase();
  if (first === '.dummy-proof') return kept;
  const { stage } = await readState(project);
  if (stage >= 4 || first === 'docs') return undefined;
  return (
    `The project is at the stage ${stage}: only docs/ is written before the stage 4. ` +
    `"${name}" comes with its batch, once the person has signed the breakdown. ` +
    'If it cannot wait, ask the person with the tool "ask".'
  );
}

/** Why a tool nobody knows cannot be given this path, or nothing when it can. */
export async function refusalToTouch(project: Project, path: string): Promise<string | undefined> {
  const isKept = await nameOf(project.root, path).then(
    (name) => name.split('/')[0]?.toLowerCase() === '.dummy-proof',
    () => false,
  );
  return isKept ? kept : undefined;
}

/**
 * Why the agent cannot run this command, or nothing when it can. It reads the text of the command, so it stops a
 * mistake, not somebody who hides one: the gates do not depend on it.
 */
export function refusalToRun(command: string): string | undefined {
  return /\.dummy-proof(?![\w-])/i.test(command.replace(/["'\\]/g, '')) ? kept : undefined;
}
