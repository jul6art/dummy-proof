import { parse } from 'yaml';
import { fileOf } from './checklist.ts';
import { read } from './files.ts';
import { identityOf } from './identity.ts';
import type { Project } from './project.ts';
import { placeAtWork, readState } from './state.ts';

/** Whether the agent gives parts of the work to agents of its own, or plays each role itself, one after the other. */
export type Work = 'sub-agents' | 'in-series';

const isWork = (value: unknown): value is Work => value === 'sub-agents' || value === 'in-series';

/** What the identity sheet says of it. The next batch starts with that. */
export async function workInSheet(project: Pick<Project, 'root'>): Promise<Work> {
  const { work } = (await identityOf(project)).values;
  return isWork(work) ? work : 'sub-agents';
}

/** How the work goes now: a batch keeps to its end the way it started with. */
export async function workOf(project: Project): Promise<Work> {
  const place = placeAtWork(await readState(project));
  if ('batch' in place) {
    const { work } = Object(parse((await read(project.root, fileOf(place))) ?? '')) as { work?: unknown };
    if (isWork(work)) return work;
  }
  return workInSheet(project);
}
