// Whether a project waits for the person, or goes on without them. What stops it is what the agent has not proven, and never
// what the person has not answered: unless they want to agree to each step themselves.
import type { Project } from './project.ts';
import { personFile, saidIn, say, sayOfApp } from './signed.ts';

type Rooted = Pick<Project, 'root'>;

const lastIn = async (root: string): Promise<Record<string, unknown> | undefined> =>
  (await saidIn(root)).findLast(({ act }) => act === 'pace');

/** Whether the project goes on without the person. Where nobody has said it, it waits: by hand, nothing passes a gate alone. */
export const isFree = async (root: string): Promise<boolean> => (await lastIn(root))?.waits === false;

/** Says it for a project where nobody has: it goes on. What the person has chosen stays. */
export async function startPace({ root }: Rooted): Promise<boolean> {
  if (await lastIn(root)) return false;
  await sayOfApp(root, 'pace', { waits: false });
  return true;
}

/** The person wants to be waited for, or not. */
export async function setPace({ root }: Rooted, waits: boolean): Promise<void> {
  if ((await lastIn(root))?.waits === waits) return;
  await say(root, personFile, { at: new Date().toISOString(), by: 'the person', act: 'pace', waits });
}
