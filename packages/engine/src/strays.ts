import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { isHeld, longestLines, read, write } from './files.ts';
import { acceptancePlace, identityOf } from './identity.ts';
import { documents, type Project } from './project.ts';
import { allowedNow, isAllowed, settingsOf } from './rules.ts';
import {
  canSign,
  isOfApp,
  isWatched,
  lastReference,
  saidIn,
  sayOfApp,
  signedHere,
  wentTo,
} from './signed.ts';
import { filesAt, isLitter, isUnder, listed, recall, remember, type Seen, treeOf } from './tree.ts';
import { register } from './workarounds.ts';

/**
 * The project as it was when its stage started. A command writes what it wants, and no hook sees it: what has changed
 * since is compared with what the stage allows. The marks are the ones of the engine: to ask git what changed would run
 * the filters and the hooks of the repository, and believe what a command says to its index.
 * Out of git: it speaks of this folder, on this machine.
 */
interface Reference {
  at: string;
  /** Every file git does not ignore: its mark, and when it was read. */
  files: Record<string, Seen>;
  /** What the engine wrote since, without the app: see `writtenIn`. */
  also?: Record<string, Seen>;
  /** What the app signed of it: the marks, and not when each one was read. */
  seal?: object;
}

const path = '.dummy-proof/proofs/raw/reference.json';

/** The files that count, or nothing without a repository. The state is the engine's: it changes at every stage. */
async function namesOf({ root, documents: kept }: Project): Promise<string[] | undefined> {
  const names = await listed(root);
  if (!names) return undefined;
  // Git is told not to see these ones, and the agent has it leave its own settings out. They have their rules all the
  // same.
  const hidden =
    kept === 'local'
      ? await filesAt(
          root,
          documents.map((name) => `docs/${name}`),
          { withLinks: true },
        )
      : [];
  const own = await settingsOf(root);
  return [...new Set([...names, ...hidden, ...own])].filter(
    (name) => !isUnder(name, '.dummy-proof') && !isLitter(name),
  );
}

const save = (root: string, reference: Reference): Promise<void> =>
  write(root, path, `${JSON.stringify(reference)}\n`, longestLines);

const marksOf = ({ at, files }: Reference): object => ({
  at,
  files: createHash('sha256')
    .update(JSON.stringify(Object.entries(files).map(([name, [print]]) => [name, print])))
    .digest('hex'),
});

/** Whether the app has signed a reference in this project: from then on, there is always one that it signed. */
const wasKnown = async (root: string): Promise<boolean> =>
  (await saidIn(root)).some(({ act }) => act === 'known');

async function isSealed(root: string, reference: Reference): Promise<boolean> {
  const { seal } = reference;
  if (!seal || !(await isOfApp(root, seal))) return false;
  const { at, files } = seal as Partial<Reference>;
  return isDeepStrictEqual({ at, files }, marksOf(reference));
}

/**
 * Whether what the files were when the stage started is not what the app wrote. Without it, or with another one, a file that
 * changed out of its stage would be as the project has always been.
 */
export async function isReferenceMoved(root: string): Promise<boolean> {
  if (!isWatched() || !(await wasKnown(root))) return false;
  // Before the file: the app can have signed another one meanwhile.
  const last = await lastReference(root);
  const reference = await readReference(root);
  if (!reference || !(await isSealed(root, reference))) return true;
  return Number((reference.seal as { n?: unknown }).n ?? 0) < last;
}

/** Keeps a reference that the app has just made, or that it knew, with what it says of it. */
async function saveOurs(root: string, { at, files }: Reference): Promise<void> {
  const reference = { at, files };
  if (!canSign()) return save(root, reference);
  const n = Math.max(Date.now(), (await lastReference(root)) + 1);
  await save(root, { ...reference, seal: await signedHere(root, { ...marksOf(reference), n }) });
  await wentTo(root, n);
  if (!(await wasKnown(root))) await sayOfApp(root, 'known');
}

/**
 * The batches that are not over, and whose acceptance tests can come after the breakdown. `open`: the person opened them since.
 * `planned`: they are of the breakdown, that can be signed before their tests are there, or they are small ones.
 */
async function comingIn(root: string): Promise<{ open: Set<string>; planned: Set<string> }> {
  const [open, planned] = [new Set<string>(), new Set<string>()];
  const listIn = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);
  for (const { act, change, place, plan, batch } of await saidIn(root)) {
    const { added, reopened } = Object(change) as Record<string, unknown>;
    for (const id of listIn(plan)) planned.add(id);
    // Its tests are written once the person said yes to it.
    if (act === 'small') planned.add(String(batch));
    if (act === 'accept') for (const id of [...listIn(added), ...listIn(reopened)]) open.add(id);
    if (act === 'close') for (const all of [open, planned]) all.delete(String(Object(place).batch));
  }
  return { open, planned };
}

/**
 * What the engine writes when the agent asks for it, and that the stage does not let change otherwise: the register of the
 * workarounds, and the acceptance tests that come after the breakdown, once they are seen red. The app takes them in what it
 * signs, the next time it does. Any program can write there: no other file is known by it.
 */
async function writtenIn(root: string, { files, also = {} }: Reference): Promise<Record<string, Seen>> {
  const all = Object.entries(also);
  if (all.length === 0) return {};
  const { acceptance } = (await identityOf({ root })).values;
  const { open, planned } = await comingIn(root);
  const placesOf = (ids: Set<string>) =>
    typeof acceptance === 'string' ? [...ids].map((id) => acceptancePlace(acceptance, id)) : [];
  // One whose tests were there has no other ones.
  const isEmpty = (place: string) => !Object.keys(files).some((name) => isUnder(name, place));
  const places = [...placesOf(open), ...placesOf(planned).filter(isEmpty)];
  return Object.fromEntries(
    all.filter(([name]) => name === register || places.some((place) => isUnder(name, place))),
  );
}

/** Takes the project as it is now for the reference. Without a repository, there is none. */
export async function takeReference(project: Project): Promise<void> {
  const { root } = project;
  const names = await namesOf(project);
  if (!names) return;
  const tree = await treeOf(root, names);
  await saveOurs(root, { at: new Date().toISOString(), files: recall(root, tree) });
}

/**
 * Signs the reference that is there again, with what the engine wrote since. One that somebody changed is not signed on the
 * way, nor one that the app has never signed: that one is for the person to take on.
 */
export async function sealReference(
  root: string,
  { isTaken = false }: { isTaken?: boolean } = {},
): Promise<void> {
  const reference = canSign() ? await readReference(root) : undefined;
  if (!reference || !(isTaken || (await wasKnown(root))) || (await isReferenceMoved(root))) return;
  const files = { ...reference.files, ...(await writtenIn(root, reference)) };
  await saveOurs(root, { ...reference, files });
}

/** Takes some files as they are now: the person approved them, and nothing else that changed becomes known. */
export async function takeFiles({ root }: Pick<Project, 'root'>, names: string[]): Promise<void> {
  const reference = await readReference(root);
  if (!reference) return;
  const seen = recall(root, await treeOf(root, names));
  if (isWatched() && !canSign()) return save(root, { ...reference, also: { ...reference.also, ...seen } });
  const files = { ...reference.files, ...(await writtenIn(root, reference)), ...seen };
  // One that somebody changed is not signed on the way: the person is told of it first.
  if (await isReferenceMoved(root)) return save(root, { ...reference, files });
  await saveOurs(root, { ...reference, files });
}

/**
 * Among these files, the ones that are as the engine knows them: there since the stage started, or written since for the
 * person. The batch at work has done nothing in them.
 */
export async function knownAmong({ root }: Pick<Project, 'root'>, names: string[]): Promise<string[]> {
  const reference = await readReference(root);
  if (!reference) return [];
  const tree = await treeOf(root, names);
  const files = { ...reference.files, ...(await writtenIn(root, reference)) };
  return names.filter((name) => tree.has(name) && tree.get(name) === files[name]?.[0]);
}

async function readReference(root: string): Promise<Reference | undefined> {
  try {
    const { at, files, also, seal } = JSON.parse((await read(root, path, longestLines)) ?? '') as Reference;
    if (typeof at !== 'string' || typeof files !== 'object' || !files) return undefined;
    const isMap = (value: unknown): value is object => typeof value === 'object' && value !== null;
    return { at, files, ...(isMap(also) ? { also } : {}), ...(isMap(seal) ? { seal } : {}) };
  } catch (error) {
    // Windows refuses it for an instant, and it is there all the same: without it, nothing would have changed.
    if (process.platform === 'win32' && isHeld(error)) throw error;
    return undefined;
  }
}

export const hasReference = async (root: string): Promise<boolean> =>
  (await readReference(root)) !== undefined;

/** The files that changed and that the stage does not allow, each with its mark, but the ones the person let go. */
export async function straysOf(project: Project, keep = false): Promise<Map<string, string>> {
  const { root } = project;
  const reference = await readReference(root);
  if (!reference) return new Map();
  const { at } = reference;
  const files = { ...reference.files, ...(await writtenIn(root, reference)) };
  remember(root, files);
  const now = await namesOf(project);
  const tree = await treeOf(root, [...Object.keys(files), ...(now ?? [])]);
  // The repository was there: without its answer, nobody knows what is new.
  if (!now) tree.set('.git', 'no answer');
  if (keep) {
    // A file read again is not read the next time.
    const seen = recall(root, tree);
    const old = Object.entries(reference.files);
    const isFresh = old.every(
      ([name, [print, stamp]]) => seen[name]?.[0] !== print || seen[name]?.[1] === stamp,
    );
    if (!isFresh) {
      const again = old.map(([name, one]) => [name, seen[name]?.[0] === one[0] ? seen[name] : one]);
      // Their marks are the same: what the app signed still is.
      await save(root, { ...reference, files: Object.fromEntries(again) });
    }
  }
  const allowed = await allowedNow(project);
  const waived = (await saidIn(root)).filter(
    (one) => one.act === 'waive' && typeof one.file === 'string' && String(one.at) >= at,
  );
  const isKnown = (name: string, print: string) =>
    print === (Object.hasOwn(files, name) ? files[name]?.[0] : 'gone') ||
    waived.some((one) => one.file === name && one.print === print);
  const settings = await settingsOf(root);
  const isFine = (name: string) => !settings.includes(name) && isAllowed(name, allowed);
  return new Map([...tree].filter(([name, print]) => !isKnown(name, print) && !isFine(name)));
}
