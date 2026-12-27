// Looks the workarounds up: when a batch starts, before the project goes online, and when the person asks.
import { homedir } from 'node:os';
import { stringify } from 'yaml';
import { agreementOf, holds } from './agreements.ts';
import { format, readChecklist } from './checklist.ts';
import { alone, write } from './files.ts';
import { gateOf, log } from './gate.ts';
import {
  commandOf,
  type Looked,
  type Lookups,
  lookedFile,
  readLook,
  type Standing,
  standingOf,
} from './lookups.ts';
import type { Project } from './project.ts';
import { run } from './run.ts';
import { settle } from './settle.ts';
import { placeAtWork, readState } from './state.ts';
import { type Lookup, workaroundsOf } from './workarounds.ts';

/** A program that asks a server has the time to answer, and no more, in minutes. */
const longestLook = 0.5;
const atOnce = 4;

/**
 * Whether the app has to look by itself: a batch or the stage that goes online was opened since the last look, a workaround
 * was never looked up, or the person has agreed to its program meanwhile. With nothing left to look up, its box is full.
 */
export async function isLookDue(project: Project): Promise<boolean> {
  const place = placeAtWork(await readState(project));
  if (!('batch' in place) && place.stage !== 6) return false;
  const all = (await standingOf(project)).filter(({ lookup }) => lookup);
  if (all.every(({ looked }) => looked && looked.state !== 'failed')) {
    const { boxes } = await gateOf(project, place);
    if (boxes.some(({ expects, status }) => expects.type === 'lookups' && status === 'empty')) return true;
  }
  const since = Date.parse((await readChecklist(project, place)).since);
  const { commands } = await agreementOf(project);
  return all.some(
    ({ looked }) =>
      !looked ||
      Date.parse(looked.at) < since ||
      (looked.why === 'not-agreed' && holds(commands, looked.command)),
  );
}

/** Looks whether each workaround can go. A program that the person has not agreed to is not run, and that is said. */
export async function lookUp(
  project: Project,
  lookups: Lookups,
  {
    env = process.env,
    minutes = longestLook,
    signal,
  }: { env?: NodeJS.ProcessEnv; minutes?: number; signal?: AbortSignal } = {},
): Promise<Standing[]> {
  const { root } = project;
  const left = (await workaroundsOf(project)).flatMap(({ id, lookup }) => (lookup ? [{ id, lookup }] : []));
  const { commands } = await agreementOf(project);
  const looks: Record<string, Looked> = {};
  const look = async (lookup: Lookup): Promise<Omit<Looked, 'at' | 'lookup'>> => {
    const template = Object.hasOwn(lookups, lookup.by) ? lookups[lookup.by] : undefined;
    let command: string[];
    try {
      command = commandOf(lookups, lookup);
    } catch {
      return { state: 'failed', why: 'no-lookup', command: [] };
    }
    if (!template || !holds(commands, command)) return { state: 'failed', why: 'not-agreed', command };
    // Out of the project: its own settings could send a program to another server, or have it start another one.
    const done = await run(homedir(), command, {
      // Nobody is there to type a password.
      env: { ...env, GIT_TERMINAL_PROMPT: '0' },
      minutes,
      isQuiet: true,
      ...(signal ? { signal } : {}),
    });
    return { ...readLook(template, lookup.until, done), command };
  };
  const next = async (): Promise<void> => {
    for (let one = left.shift(); one; one = left.shift())
      looks[one.id] = { at: new Date().toISOString(), lookup: one.lookup, ...(await look(one.lookup)) };
  };
  await Promise.all(Array.from({ length: atOnce }, next));
  await alone(root, async () => {
    const all = await workaroundsOf(project);
    const kept = Object.fromEntries(all.flatMap(({ id }) => (looks[id] ? [[id, looks[id]]] : [])));
    await write(root, lookedFile, stringify(kept, { ...format, aliasDuplicateObjects: false }));
    const some = (state: Looked['state']) => Object.keys(kept).filter((id) => kept[id]?.state === state);
    await log(project, 'looked-up', { ready: some('ready'), failed: some('failed') });
  });
  await settle(project, placeAtWork(await readState(project)), ({ type }) => type === 'lookups');
  return standingOf(project);
}
