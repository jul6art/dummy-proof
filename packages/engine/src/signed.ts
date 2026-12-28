// Who wrote a line. The agent works under the account of the person: a program that it starts can write what they never
// said. The app signs what they do, with a key that the system keeps for it, and what is not signed counts for nothing.
import { createHash, createPublicKey, randomUUID, verify } from 'node:crypto';
import { append, readLines } from './files.ts';

/** What the person did, one line for each: they signed, waived, refused, or approved. What the app closed is there too. */
export const personFile = '.dummy-proof/person.jsonl';

export interface Keys {
  /** The public one. */
  key: string;
  /** Only the app has the other one. */
  sign?: (text: string) => string;
}

/** The keys of this installation. By hand there are none, and what is written is believed: only the app opens a gate. */
let own: Keys | undefined;
const verified = new Map<string, boolean>();

export function useKeys(keys: Keys | undefined): void {
  own = keys;
  verified.clear();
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
  const about = `${signature} ${text}`;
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

/** The mark of a line, for the person to take it on as it is. */
export const printOfLine = (line: object): string =>
  createHash('sha256').update(JSON.stringify(line)).digest('hex').slice(0, 32);

/** What the lines of the person say of the other ones: which project they are of, and what else they take on. */
export interface Known {
  /** Signed for another project, a line says nothing of this one. */
  project?: string;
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

function knownIn(lines: Line[]): Known {
  const mine = lines.filter((line) => isSignedBy(line, own?.key));
  const project = mine.find(({ act }) => act === 'begin')?.project;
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
  return { ...(typeof project === 'string' ? { project } : {}), taken, left, gone };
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
const lastRank = (ours: Line[]): number => Math.max(firstRank(ours) - 1, ...ours.map(rankOf));

/**
 * The lines of this app that somebody took out of a file, by their ranks, and that the person was not told of. The last ones
 * are not among them: nothing comes after them to say that they were there.
 */
export async function goneFrom(root: string, file: string): Promise<string[]> {
  if (!own) return [];
  const { lines, known } = await linesOf(root, file);
  const ours = oursIn(lines, known);
  const there = new Set(ours.map(rankOf));
  const [first, last] = [firstRank(ours), lastRank(ours)];
  return Array.from({ length: last - first + 1 }, (_, i) => first + i)
    .filter((rank) => !there.has(rank))
    .map((rank) => `${file} ${rank}`)
    .filter((one) => !known.gone.has(one));
}

/** All the lines of a file, and what is known of them. */
export async function linesOf(root: string, file: string): Promise<{ lines: Line[]; known: Known }> {
  const lines = await readLines(root, file);
  return { lines, known: knownIn(file === personFile ? lines : await readLines(root, personFile)) };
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
  const { project } = knownIn(await readLines(root, personFile));
  if (project !== undefined) return project;
  const name = randomUUID();
  await append(root, personFile, signed({ at: now(), by: 'the app', act: 'begin', n: 1 }, name));
  return name;
}

/** Adds lines to a file of the person, signed when this program is the app. */
export async function say(root: string, file: string, ...lines: object[]): Promise<void> {
  if (!canSign()) return append(root, file, ...lines);
  const project = await projectOf(root);
  const { lines: all, known } = await linesOf(root, file);
  const last = lastRank(oursIn(all, known));
  await append(root, file, ...lines.map((line, i) => signed({ ...line, n: last + 1 + i }, project)));
}

/**
 * Writes what the app itself has done: it opened a gate or closed one, or it knows the files of the project. Nothing by hand:
 * nobody could tell it from what a program writes.
 */
export async function sayOfApp(
  root: string,
  act: 'open' | 'close' | 'known',
  about: object = {},
): Promise<void> {
  if (canSign()) await say(root, personFile, { at: now(), by: 'the app', act, ...about });
}

/** A thing that this app has read by itself, for it to be known later. */
export async function signedHere<T extends object>(root: string, thing: T): Promise<T> {
  return canSign() ? (signed(thing, await projectOf(root)) as T) : thing;
}

/** What says whether this app wrote a thing, for this project. Always, when nobody looks after it. */
export async function ofAppIn(root: string): Promise<(thing: object) => boolean> {
  if (!own) return () => true;
  const known = knownIn(await readLines(root, personFile));
  return (thing) => isOurs(thing as Line, known);
}

export const isOfApp = async (root: string, thing: object): Promise<boolean> => (await ofAppIn(root))(thing);
