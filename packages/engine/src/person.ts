// What only the person does. The app is the only program that uses these: neither the plugin nor its server can.
import type { Place } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone, append } from './files.ts';
import { changeBox, follow, lastRunOf, log, openGate, type Proof, personFile, proofIn } from './gate.ts';
import { changeFolders, type Project } from './project.ts';
import { prove, toSign } from './prove.ts';
import { placeAtWork, readState, writeState } from './state.ts';
import { straysOf } from './strays.ts';
import { isUnder, nameOf } from './tree.ts';

/** No name and no address: the files of a project can be public. */
async function write({ root }: Project, act: 'sign' | 'waive', about: object): Promise<void> {
  await append(root, personFile, { at: new Date().toISOString(), by: 'the person', act, ...about });
}

/**
 * Signs the gate of the stage at work, the one the person has in front of them: `seen` is its print. Refused when a
 * box has changed since. When one changes afterwards, the gate has to be signed again.
 */
export async function sign(project: Project, seen: string): Promise<void> {
  await alone(project.root, async () => {
    const state = await readState(project);
    const place = { stage: state.stage };
    const { print } = await openGate(project, place);
    if (print !== seen) {
      throw new EngineError('changed', `The gate of the stage ${place.stage} has changed since it was read`);
    }
    await write(project, 'sign', { place, gate: print });
    state.status = 'signed';
    await writeState(project.root, state);
    await log(project, 'signed', { place });
  });
}

function checkReason(reason: string): void {
  if (typeof reason !== 'string' || !reason.trim()) throw new EngineError('damaged', 'A waiver has a reason');
}

/** Signs what a box asks the person to look at. `seen` is the mark of the files they had in front of them. */
export async function signBox(project: Project, place: Place, box: string, seen: string): Promise<Proof> {
  await alone(project.root, async () => {
    if ((await toSign(project, place, box)) !== seen) {
      throw new EngineError('changed', `What the box ${box} is about has changed since it was read`);
    }
    await write(project, 'sign', { place, box, files: seen });
    await log(project, 'signed', { place, box });
  });
  return prove(project, place, box);
}

/** Lets a box go without its proof, for a reason that stays written. */
export async function waive(project: Project, place: Place, box: string, reason: string): Promise<void> {
  checkReason(reason);
  await changeBox(project, place, box, async (one, { since }) => {
    const last = await proofIn(project.root, lastRunOf(place, box).attempt, place, one, since);
    // The number of tests they let go: the next batch has no fewer.
    const tests = last?.reason === 'fewer-tests' ? last.count?.tests : undefined;
    await write(project, 'waive', { place, box, reason, ...(tests === undefined ? {} : { tests }) });
    return { event: 'waived', status: 'waived' };
  });
}

/**
 * Lets a file stay as it is now, though the stage does not allow it, or all the ones of a folder. Changed again, it
 * needs another waiver. It lasts as long as the stage, whatever batch is at work.
 */
export async function waiveStray(project: Project, path: string, reason: string): Promise<void> {
  checkReason(reason);
  const asked = await nameOf(project.root, path);
  await alone(project.root, async () => {
    const place = placeAtWork(await readState(project));
    const strays = [...(await straysOf(project))].filter(([name]) => isUnder(name, asked));
    if (strays.length === 0) throw new EngineError('unknown', `Nothing to let go in ${asked}`);
    for (const [file, print] of strays) await write(project, 'waive', { place, file, print, reason });
    await follow(project, place, true);
    await log(project, 'waived', { place, files: strays.map(([file]) => file) });
  });
}

/** Lets the agent read a folder out of the project, from its next session on. */
export const openFolder = (project: Project, folder: string): Promise<void> =>
  changeFolders(project, folder, true);

export const closeFolder = (project: Project, folder: string): Promise<void> =>
  changeFolders(project, folder, false);
