// Who wrote a line. The agent works under the account of the person: a program that it starts can write what they never
// said. The app signs what they do, with a key that the system keeps for it, and what is not signed counts for nothing.
import { createHash, createPublicKey, hash, randomUUID, verify } from 'node:crypto';
import { afterwards, append, readLines } from './files.ts';
import { farthest, further, type Head, isSame, readHeads, together, withHead, writeHeads } from './heads.ts';

/** What the person did, one line for each: they signed, waived, refused, or approved. What the app closed is there too. */
export const personFile = '.dummy-proof/person.jsonl';

export interface Keys {
  /** The public one. */
  key: string;
  /** Only the app has the other one. */
  sign?: (text: string) => string;
  /** The file where the app keeps how far it went in each project. Without it, nobody knows. */
  heads?: string;
}

/** The keys of this installation. By hand there are none, and what is written is believed: only the app opens a gate. */
let own: Keys | undefined;
const verified = new Map<string, boolean>();
/** What the app knows since it is open: an older file, put back meanwhile, does not change it. */
let heads: Head[] = [];
/** What the list is signed for, in the place of a project. */
const listName = 'heads';
let turn: Promise<unknown> = Promise.resolve();

/**
 * One look at the list at a time, with the change that it is for. Read while another project goes on, it would bring back
 * the folders that this one has left, with less than what is known now.
 */
function inTurn<T>(act: () => Promise<T>): Promise<T> {
  const done = turn.then(act);
  turn = done.catch(() => {});
  return done;
}

export function useKeys(keys: Keys | undefined): void {
  own = keys;
  verified.clear();
  heads = [];
}

/** Whether this program can say what the person does, or what the app has seen by itself. */
export const canSign = (): boolean => own?.sign !== undefined;
export const isWatched = (): boolean => own !== undefined;
/** The public key of what this program signs. */
export const ownKey = (): string | undefined => (own?.sign ? own.key : undefined);

type Line = Record<string, unknown>;

/** Whether what is there is what this key signed, to the last letter. */
export function isSignedBy(line: object, key: unknown): boolean {
  const { signature, ...said } = line as Line;
  if (typeof key !== 'string' || typeof signature !== 'string' || said.key !== key) return false;
  const text = JSON.stringify(said);
  // By its mark: some are long, and they are many.
  const about = hash('sha256', `${signature} ${text}`);
  const known = verified.get(about);
  if (known !== undefined) return known;
  let isGood = false;
  try {
    const from = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: key }, format: 'jwk' });
    isGood = verify(null, Buffer.from(text), from, Buffer.from(signature, 'base64url'));
  } catch {
    // Not a key, or not a signature.
  }
  // The same lines are read at each look at a gate.
  if (verified.size > 20_000) verified.clear();
  verified.set(about, isGood);
  return isGood;
}

/** The key that this program looks for, whether it can sign with it or not. */
export const keyInUse = (): string | undefined => own?.key;

/** Signs what the app keeps of its own, out of any project, under a name. By hand, it is as it was. */
export const signList = <T extends object>(list: T, name: string): T => signed(list, name) as T;

/** Whether the app wrote what is kept under this name. Always by hand, when nobody looks after it. */
export function isListOfApp(list: unknown, name: string): boolean {
  if (!own) return true;
  const said = Object(list) as Line;
  return said.project === name && isSignedBy(said, own.key);
}

/** The mark of a line, for the person to take it on as it is. */
export const printOfLine = (line: object): string =>
  createHash('sha256').update(JSON.stringify(line)).digest('hex').slice(0, 32);

/** What the lines of the person say of the other ones: which project they are of, and what else they take on. */
export interface Known {
  /** Signed for another project, a line says nothing of this one. */
  project?: string;
  /** How far the app went in it. */
  head?: Head;
  /** Where each of them goes: after which line of this app, by its rank, and in which order. */
  taken: Map<string, { after: number; order: number }>;
  /** The lines that they were shown, and left out. */
  left: Set<string>;
  /** The lines of this app that are not there any more, and that they were told of. */
  gone: Set<string>;
}

/** What a line says, without its signature: the same one can be written in more than one way. */
const wordsOf = ({ signature: _, ...said }: Line): string => JSON.stringify(said);
export const rankOf = ({ n }: Line): number => (typeof n === 'number' ? n : 0);

/** What the app knows of its projects, with what is written: that can only be behind, or of one that it has not met yet. */
const allHeads = (): Promise<Head[]> => inTurn(readAll);

async function readAll(): Promise<Head[]> {
  if (!own?.heads) return [];
  const { heads: file } = own;
  const found = await readHeads(file);
  const all = together(heads, found && isListOfApp(found, listName) ? found.heads : []);
  // The app remembers it, in case an older one is put back.
  if (canSign()) heads = all;
  return all;
}

/** Has the app remember how far it went, from its start: what is written can be changed from then on. */
export async function rememberHeads(): Promise<void> {
  await allHeads();
}

/** The folders that a project has left, of the ones where the app knew it. The others have a copy of it. */
async function leftOf(its: Head[]): Promise<Head[]> {
  const left: Head[] = [];
  for (const one of its) {
    const lines = one.root === '' ? [] : await readLines(one.root, personFile).catch(() => []);
    if (!lines.some((line) => line.project === one.project && isSignedBy(line, own?.key))) left.push(one);
  }
  return left;
}

/**
 * How far the app went in the project of a folder. `begun`: the one that its files say that they are of. One that moved, or a
 * copy, is known by it, as far as the project went in any folder. Where the app knew another project, files that have left no
 * folder were put in the place of the ones that were there.
 */
async function headIn(all: Head[], root: string, begun: unknown): Promise<Head | undefined> {
  const here = all.find((one) => one.root === root);
  if (here && (begun === undefined || here.project === begun)) return here;
  const its = all.filter(({ project }) => project === begun);
  if (here && (await leftOf(its)).length === 0) return here;
  return farthest(its, root);
}

/** Keeps the list as it is known. What was said is said: not kept, the person is asked about it the next time. */
const keepHeads = (file: string): Promise<void> =>
  writeHeads(file, signed({ heads }, listName)).catch(() => {});

/** Keeps that the app went further. A change that is undone has gone nowhere. */
async function goFurther(head: Head, to: Partial<Pick<Head, 'lines' | 'reference'>>): Promise<void> {
  const { heads: file } = own ?? {};
  if (!file) return;
  const change = async () => {
    const its = (await readAll()).filter(({ project }) => project === head.project);
    // It is known here from now on. What was known of where it was would say less than that, one day.
    const left = its.some((one) => isSame(one, head)) ? [] : await leftOf(its);
    const known = heads.find((one) => isSame(one, head));
    const others = heads.filter((one) => !left.some((gone) => isSame(one, gone)));
    heads = withHead(others, further(known ? further(known, head) : head, to));
    await keepHeads(file);
  };
  await afterwards(() => inTurn(change));
}

/** Nothing of a project that was there before is known of the one that starts in this folder. */
export async function forgetHead(root: string): Promise<void> {
  const { heads: file } = own ?? {};
  if (!file || !canSign()) return;
  await inTurn(async () => {
    await readAll();
    heads = heads.map((one) => (one.root === root ? { ...one, root: '' } : one));
    await keepHeads(file);
  });
}

async function knownIn(root: string, lines: Line[], all: Head[]): Promise<Known> {
  const mine = lines.filter((line) => isSignedBy(line, own?.key));
  const begun = mine.find(({ act }) => act === 'begin')?.project;
  const head = await headIn(all, root, begun);
  const project = head?.project ?? begun;
  const taken: Known['taken'] = new Map();
  const [left, gone] = [new Set<string>(), new Set<string>()];
  for (const { act, project: its, lines: prints, after, gone: ranks } of mine) {
    if (its !== project) continue;
    for (const [i, print] of (Array.isArray(prints) ? prints : []).entries()) {
      const rank = Array.isArray(after) ? Number(after[i] ?? 0) : 0;
      if (act === 'own' && !taken.has(print)) taken.set(print, { after: rank, order: taken.size });
      if (act === 'leave') left.add(print);
    }
    if (act === 'own' && Array.isArray(ranks)) for (const one of ranks) gone.add(one);
  }
  return {
    ...(typeof project === 'string' ? { project } : {}),
    ...(head ? { head } : {}),
    taken,
    left,
    gone,
  };
}

export const isOurs = (line: Line, { project }: Known): boolean =>
  project !== undefined && line.project === project && isSignedBy(line, own?.key);

/** What this app wrote in a file, each line once and in its order, wherever a program has put them since. */
function oursIn(lines: Line[], known: Known): Line[] {
  const once = new Map<string, Line>();
  for (const line of lines) if (isOurs(line, known)) once.set(wordsOf(line), line);
  return [...once.values()].sort((one, other) => rankOf(one) - rankOf(other));
}

/** The first rank that is given to a line. The ones before it were written without one. */
const firstRank = (ours: Line[]): number => ours.filter((line) => rankOf(line) === 0).length + 1;
/** The last one that was given, whether its line is still there or not. */
const lastRank = (ours: Line[], file: string, { head }: Known): number =>
  Math.max(firstRank(ours) - 1, head?.lines[file] ?? 0, ...ours.map(rankOf));

/** The lines of this app that somebody took out of a file, by their ranks, and that the person was not told of. */
export async function goneFrom(root: string, file: string): Promise<string[]> {
  if (!own) return [];
  const { lines, known } = await linesOf(root, file);
  const ours = oursIn(lines, known);
  const there = new Set(ours.map(rankOf));
  const [first, last] = [firstRank(ours), lastRank(ours, file, known)];
  return Array.from({ length: last - first + 1 }, (_, i) => first + i)
    .filter((rank) => !there.has(rank))
    .map((rank) => `${file} ${rank}`)
    .filter((one) => !known.gone.has(one));
}

/** All the lines of a file, and what is known of them. */
export async function linesOf(root: string, file: string): Promise<{ lines: Line[]; known: Known }> {
  // Before the lines: the app can only have written more of them since.
  const all = await allHeads();
  const lines = await readLines(root, file);
  const words = file === personFile ? lines : await readLines(root, personFile);
  return { lines, known: await knownIn(root, words, all) };
}
const knownOf = async (root: string): Promise<Known> => (await linesOf(root, personFile)).known;
/** The name that the app gave to the project of a folder, once it has signed something there. */
export const nameHere = async (root: string): Promise<string | undefined> => (await knownOf(root)).project;

/** Whether the app has signed this project, and does not know how far it went: its folder comes from elsewhere. */
export async function isHeadless(root: string): Promise<boolean> {
  if (!own?.heads) return false;
  const { project, head } = await knownOf(root);
  return project !== undefined && !head;
}

/**
 * The lines that the person wrote from this app, or that they took on: in the order that this app signed, and not in the one
 * of the file. A line that comes after another one can undo it.
 */
export async function saidIn(root: string, file: string = personFile): Promise<Line[]> {
  if (!own) return readLines(root, file);
  const { lines, known } = await linesOf(root, file);
  const all = oursIn(lines, known).map((line, order) => ({ line, after: rankOf(line), order: -1, i: order }));
  const seen = new Set<string>();
  for (const line of lines) {
    const print = printOfLine(line);
    const place = isOurs(line, known) ? undefined : known.taken.get(print);
    if (!place || seen.has(print)) continue;
    seen.add(print);
    all.push({ line, ...place, i: 0 });
  }
  return all
    .sort((one, other) => one.after - other.after || one.order - other.order || one.i - other.i)
    .map(({ line }) => line);
}

const now = () => new Date().toISOString();

/** What goes with a thing that the app says, for the others to know that it did. */
function signed(line: object, project: string): object {
  if (!own?.sign) return line;
  // As it will be read again: what is not there is not signed.
  const said = JSON.parse(JSON.stringify({ ...line, project, key: own.key })) as object;
  return { ...said, signature: own.sign(JSON.stringify(said)) };
}

/** The name of the project in all that is signed for it. The first line of this app gives it. */
async function projectOf(root: string): Promise<string> {
  const { project } = await knownOf(root);
  if (project !== undefined) return project;
  const name = randomUUID();
  await append(root, personFile, signed({ at: now(), by: 'the app', act: 'begin', n: 1 }, name));
  await goFurther({ project: name, root, lines: {}, reference: 0 }, { lines: { [personFile]: 1 } });
  return name;
}

/** Adds lines to a file of the person, signed when this program is the app. */
export async function say(root: string, file: string, ...lines: object[]): Promise<void> {
  if (!canSign()) return append(root, file, ...lines);
  const project = await projectOf(root);
  const { lines: all, known } = await linesOf(root, file);
  const last = lastRank(oursIn(all, known), file, known);
  await append(root, file, ...lines.map((line, i) => signed({ ...line, n: last + 1 + i }, project)));
  // Without one, the person has to be told first: see `startHead`.
  if (known.head) await goFurther(known.head, { lines: { [file]: last + lines.length } });
}

/** Keeps how far a project went that the person takes on as it is. */
export async function startHead(root: string, files: string[]): Promise<void> {
  const { project, head } = await knownOf(root);
  if (!canSign() || project === undefined || head) return;
  const lines: Record<string, number> = {};
  for (const file of files) {
    const { lines: all, known } = await linesOf(root, file);
    lines[file] = lastRank(oursIn(all, known), file, known);
  }
  await goFurther({ project, root, lines, reference: 0 }, {});
}

/**
 * Writes what the app itself has done: it opened a gate or closed one, or it knows the files of the project. Nothing by hand:
 * nobody could tell it from what a program writes.
 */
export async function sayOfApp(
  root: string,
  act: 'open' | 'close' | 'known' | 'pace',
  about: object = {},
): Promise<void> {
  if (canSign()) await say(root, personFile, { at: now(), by: 'the app', act, ...about });
}

/** A thing that this app has read by itself, for it to be known later. */
export async function signedHere<T extends object>(root: string, thing: T): Promise<T> {
  return canSign() ? (signed(thing, await projectOf(root)) as T) : thing;
}

/** When the app signed the last reference of the files. One that is older was put back by somebody else. */
export const lastReference = async (root: string): Promise<number> =>
  (await knownOf(root)).head?.reference ?? 0;

/** Keeps that a reference was signed, once it is there. */
export async function wentTo(root: string, reference: number): Promise<void> {
  const { head } = await knownOf(root);
  if (head) await goFurther(head, { reference });
}

/** What says whether this app wrote a thing, for this project. Always, when nobody looks after it. */
export async function ofAppIn(root: string): Promise<(thing: object) => boolean> {
  if (!own) return () => true;
  const known = await knownOf(root);
  return (thing) => isOurs(thing as Line, known);
}

export const isOfApp = async (root: string, thing: object): Promise<boolean> => (await ofAppIn(root))(thing);
