// Whether what a workaround waits for has come: a version that is out, a ticket that is closed. The packs bring the programs
// that can say it. They read, and write nothing: no other one is run for a workaround.
import { isDeepStrictEqual } from 'node:util';
import { agreementOf, holds } from './agreements.ts';
import { EngineError } from './errors.ts';
import { read, readYaml } from './files.ts';
import type { Pack } from './packs.ts';
import type { Project } from './project.ts';
import type { Run } from './run.ts';
import { filesAt } from './tree.ts';
import { type Lookup, type Workaround, workaroundsOf } from './workarounds.ts';

/** What each program says, and how it is read. */
export interface LookupTemplate {
  /** In each language of its pack. */
  label: Record<string, string>;
  /** A program and its arguments. `{what}` is the name or the address that it is asked about. */
  command: string[];
  /** What `{what}` can be, from its first character to the last one. */
  what: string;
  /** The key of what it prints, when that is JSON. Without it, each word that it prints is looked at. */
  at?: string;
  /** What stands before what counts, in each word: the ones without it are left out. */
  after?: string;
  /** `version`: one as new as the one that is waited for. Another word: the one that it says once the wait is over. */
  until: string;
}
export type Lookups = Record<string, LookupTemplate>;

/** What the last look saw of a workaround. What could not be looked at is never said to be in place. */
export interface Looked {
  at: string;
  state: 'in-place' | 'ready' | 'failed';
  /** What was looked up. The register can say something else since then. */
  lookup: Lookup;
  command: string[];
  /** Why nobody knows. */
  why?: 'not-agreed' | 'not-started' | 'too-long' | 'exit-code' | 'unreadable' | 'no-lookup';
  /** The version that is out, or the word that the program said. */
  said?: string;
}

/** A workaround, and what is known of it now. */
export interface Standing extends Workaround {
  looked?: Looked;
  /** The files that it names and that do not carry it any more. */
  gone?: string[];
}

export const lookedFile = '.dummy-proof/lookups.yaml';

/** What the packs bring, the first ones first: a pack can add one, and not change the one of another. */
export const lookupsIn = (packs: Pick<Pack, 'lookups'>[]): Lookups =>
  Object.assign({}, ...[...packs].reverse().map(({ lookups }) => lookups));

const versionForm = /^(\D*?)(\d+(?:\.\d+)*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
interface Version {
  before: string;
  numbers: number[];
  /** Not one that is out for everybody yet. */
  early?: string;
}
function versionIn(text: string): Version | undefined {
  const [, before, numbers, early] = versionForm.exec(text) ?? [];
  if (before === undefined || !numbers) return undefined;
  return {
    before: before === 'v' ? '' : before,
    numbers: numbers.split('.').map(Number),
    ...(early ? { early } : {}),
  };
}

/** The year of a date, or a date in one number. A version that is counted never goes that far. */
const isDated = ({ numbers }: Version): boolean => (numbers[0] ?? 0) >= 1000;

const order = (one: Version, other: Version): number => {
  for (let i = 0; i < Math.max(one.numbers.length, other.numbers.length); i++) {
    const less = (one.numbers[i] ?? 0) - (other.numbers[i] ?? 0);
    if (less !== 0) return less;
  }
  if (!one.early || !other.early) return Number(!one.early) - Number(!other.early);
  return one.early.localeCompare(other.early, 'en', { numeric: true });
};

/** The program that says whether a workaround can go, or why there is none. Nothing else is ever run for it. */
export function commandOf(lookups: Lookups, { by, what, until }: Lookup): string[] {
  const template = Object.hasOwn(lookups, by) ? lookups[by] : undefined;
  if (!template) {
    const known = Object.keys(lookups).sort().join(', ');
    throw new EngineError(
      'unknown',
      `Nothing looks "${by}" up: a workaround is looked up by one of ${known || 'none here'}, and by no other program`,
    );
  }
  if (what.startsWith('-') || !new RegExp(`^(?:${template.what})$`, 'u').test(what))
    throw new EngineError('damaged', `"${what}" is not what "${by}" can be asked about: ${template.what}`);
  if (template.until !== 'version') {
    if (until !== undefined)
      throw new EngineError(
        'damaged',
        `"${by}" says by itself when the wait is over: it waits for no version`,
      );
  } else if (!until || !versionIn(until))
    throw new EngineError('damaged', `"${by}" waits for a version, like "2.4.0"`);
  return template.command.map((one) => one.replaceAll('{what}', what));
}

const textsIn = (value: unknown): string[] =>
  typeof value === 'string' || typeof value === 'number'
    ? [String(value)]
    : typeof value === 'object' && value
      ? Object.values(value).flatMap(textsIn)
      : [];

function wordsIn(printed: string, { at, after }: LookupTemplate): string[] {
  let words: string[];
  if (at === undefined) words = printed.split(/[\s",[\]]+/).filter(Boolean);
  else {
    try {
      words = textsIn(Object(JSON.parse(printed))[at]);
    } catch {
      return [];
    }
  }
  return after ? words.filter((one) => one.startsWith(after)).map((one) => one.slice(after.length)) : words;
}

/** What a program said, against what is waited for. */
export function readLook(
  template: LookupTemplate,
  until: string | undefined,
  { exitCode, stopped, printed = '' }: Pick<Run, 'exitCode' | 'stopped' | 'printed'>,
): Pick<Looked, 'state' | 'why' | 'said'> {
  if (stopped) return { state: 'failed', why: stopped === 'too-long' ? 'too-long' : 'unreadable' };
  if (exitCode === undefined) return { state: 'failed', why: 'not-started' };
  if (exitCode !== 0) return { state: 'failed', why: 'exit-code' };
  const words = wordsIn(printed, template);
  if (template.until !== 'version') {
    const [said] = words;
    if (said === undefined) return { state: 'failed', why: 'unreadable' };
    return { state: said.toLowerCase() === template.until.toLowerCase() ? 'ready' : 'in-place', said };
  }
  const wanted = versionIn(until ?? '');
  const out = words
    .map((word) => ({ word, version: versionIn(word) }))
    .flatMap(({ word, version }) => (version ? [{ word, version }] : []))
    .filter(
      ({ version }) =>
        wanted &&
        version.before === wanted.before &&
        isDated(version) === isDated(wanted) &&
        (!version.early || !!wanted.early),
    )
    .sort((one, other) => order(other.version, one.version));
  const [newest] = out;
  // A repository without a version, or one that names them in another way: nobody can say.
  if (!wanted || !newest) return { state: 'failed', why: 'unreadable' };
  return { state: order(newest.version, wanted) >= 0 ? 'ready' : 'in-place', said: newest.word };
}

const states = ['in-place', 'ready', 'failed'];

async function lookedIn(root: string): Promise<Record<string, Looked>> {
  const all = Object(await readYaml(root, lookedFile)) as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(all).filter(([, one]) => {
      const { at, state, command } = Object(one) as Record<string, unknown>;
      return (
        !Number.isNaN(Date.parse(String(at))) && states.includes(String(state)) && Array.isArray(command)
      );
    }),
  ) as Record<string, Looked>;
}

/** The files of a workaround that are gone, or in which nobody finds what it had left there. */
async function goneFrom(root: string, { files, trace }: Workaround): Promise<string[]> {
  const there = await filesAt(root, files);
  const gone: string[] = [];
  for (const path of files) {
    const isThere = there.includes(path);
    const text = isThere && trace ? await read(root, path).catch(() => trace) : undefined;
    if (!isThere || (trace && !text?.includes(trace))) gone.push(path);
  }
  return gone;
}

/** What stands in the project, and what the last look saw of each one. */
export async function standingOf({ root }: Pick<Project, 'root'>): Promise<Standing[]> {
  const [all, looks] = [await workaroundsOf({ root }), await lookedIn(root)];
  return Promise.all(
    all.map(async (one): Promise<Standing> => {
      const [looked, gone] = [looks[one.id], await goneFrom(root, one)];
      const isOfIt = one.lookup && isDeepStrictEqual(looked?.lookup, one.lookup);
      return { ...one, ...(looked && isOfIt ? { looked } : {}), ...(gone.length > 0 ? { gone } : {}) };
    }),
  );
}

/** The programs that look the workarounds up, and that the person has not agreed to. */
export async function lookupsToAgree(project: Project, lookups: Lookups): Promise<string[][]> {
  const { commands } = await agreementOf(project);
  // Written by hand, it is not a register any more: nothing of it is run.
  const all = await workaroundsOf(project).catch(() => []);
  const found: string[][] = [];
  for (const { lookup } of all) {
    if (!lookup) continue;
    try {
      const command = commandOf(lookups, lookup);
      if (!holds(commands, command) && !holds(found, command)) found.push(command);
    } catch {
      // No pack brings it here: it is not run, and the look says so.
    }
  }
  return found;
}
