// What only the person does. The app is the only program that uses these: neither the plugin nor its server can.
import type { Place } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone, append } from './files.ts';
import { changeBox, log, openGate, personFile } from './gate.ts';
import type { Project } from './project.ts';
import { readState, writeState } from './state.ts';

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

/** Lets a box go without its proof, for a reason that stays written. */
export async function waive(project: Project, place: Place, box: string, reason: string): Promise<void> {
  if (typeof reason !== 'string' || !reason.trim()) throw new EngineError('damaged', 'A waiver has a reason');
  await changeBox(project, place, box, async () => {
    await write(project, 'waive', { place, box, reason });
    return { event: 'waived', status: 'waived' };
  });
}
