import { isOfBefore } from './adoption.ts';
import type { BoxTemplate } from './checklist.ts';
import { changedSince, isAsIn, isNamedIn, startedFrom } from './commits.ts';
import { inside, read, write } from './files.ts';
import { git } from './git.ts';
import { isOfProduct } from './identity.ts';
import { type Project, readSheet } from './project.ts';
import { isNeverThere, isSecretFile, looksSecret } from './secrets.ts';
import { checkName } from './state.ts';
import { digestOf, filesCovered, isCovered, treeOf } from './tree.ts';

const longestStart = 64 * 1024 * 1024;
const longestDiff = 40_000;
/** The files as they were when the batch started, out of git. */
const startOf = (batch: string) => `.dummy-proof/proofs/raw/batches/${checkName(batch)}/start.json`;

/** What a batch has changed. */
export interface Changes {
  /** Null when nobody knows. */
  changed: string[] | null;
  diff?: string;
}

/** The document that every batch writes again, by the boxes of its gate. */
export const written = (boxes: BoxTemplate[]): string[] =>
  boxes.flatMap(({ expects }) => (expects.type === 'file' && expects.during ? [expects.path] : []));

export const markOf = async (root: string, path: string): Promise<string | null> =>
  digestOf(await inside(root, path)).catch(() => null);

/** Keeps the files as they are when a batch starts: what it changed is known from there. */
export async function keepStart({ root }: Project, batch: string, boxes: BoxTemplate[] = []): Promise<void> {
  const files = await filesCovered(root);
  if (!files) return;
  const documents: Record<string, string | null> = {};
  for (const path of written(boxes)) documents[path] = await markOf(root, path);
  const start = {
    files: Object.fromEntries(await treeOf(root, files)),
    documents,
  };
  await write(root, startOf(batch), JSON.stringify(start), longestStart);
}

interface Start {
  files?: Record<string, string>;
  documents?: Record<string, string | null>;
}

/** What was kept when the batch started. A file that was cut in the middle says no more than one that is not there. */
async function startKept(root: string, batch: string): Promise<Start> {
  const text = await read(root, startOf(batch), longestStart);
  try {
    const { files, documents } = Object(JSON.parse(text ?? '')) as Start;
    return { ...(files ? { files } : {}), ...(documents ? { documents } : {}) };
  } catch {
    return {};
  }
}

/**
 * The names of the files that the batch has changed. On another computer, nobody kept them as they were: the commit it was
 * started from says it. Without one, nobody knows.
 */
async function namesOf(root: string, batch: string, from: string | undefined): Promise<string[] | undefined> {
  const [{ files: kept }, files] = [await startKept(root, batch), await filesCovered(root)];
  if (!files) return undefined;
  if (!kept) return from ? (await changedSince(root, from))?.filter(isCovered) : undefined;
  const before = new Map(Object.entries(kept));
  const now = await treeOf(root, files);
  return [...new Set([...before.keys(), ...now.keys()])]
    .filter((path) => before.get(path) !== now.get(path))
    .sort();
}

/**
 * The files of the product that the batch has changed: neither a test, nor what was put around it to run them. The foundation
 * of a project that had code before describes that code, and changes nothing of what was there.
 */
export async function codeChangedIn(
  root: string,
  batch: string,
  installs: string[] = [],
): Promise<string[] | undefined> {
  const [changed, sheet] = [await changedNames(root, batch), await readSheet(root)];
  const isThere = await isOfBefore(root);
  return changed?.filter((name) => isOfProduct(name, sheet, isThere(name) ? [] : installs));
}

/** The names alone of the files that the batch has changed, or nothing when nobody knows. */
export const changedNames = async (root: string, batch: string): Promise<string[] | undefined> =>
  namesOf(root, batch, await startedFrom(root, batch));

/** What the batch has changed: the names of the files, and the lines of the ones git knew when it started. */
export async function changedBy(root: string, batch: string): Promise<Changes> {
  const from = await startedFrom(root, batch);
  const changed = await namesOf(root, batch, from);
  if (!changed) return { changed: null };
  if (!from) return { changed };
  // No program that the repository names runs here.
  const how = ['diff', '--no-ext-diff', '--no-textconv', '--no-color', from, '--'];
  const linesOf = async (paths: string[]) =>
    paths.length > 0 ? ((await git(root, ...how, ...paths.map((path) => `:(literal)${path}`))) ?? '') : '';
  let diff = await linesOf(changed.filter((path) => !isSecretFile(path)));
  // Some are only named like a file of keys, as `secrets.ts`: their lines say it.
  for (const path of changed.filter((path) => isSecretFile(path) && !isNeverThere(path))) {
    const lines = await linesOf([path]);
    if (!looksSecret(lines)) diff += lines;
  }
  return {
    changed,
    ...(diff.length > longestDiff
      ? { diff: `${diff.slice(0, longestDiff)}\n[Too long: read the other files]` }
      : diff
        ? { diff }
        : {}),
  };
}

/**
 * Why a document does not speak of the batch: it is the one of the batch before. On another computer nobody kept it as it
 * was, and the commit that the batch was started from says it. Without one, nobody can say that it was written.
 */
export async function whyNotWritten(
  root: string,
  batch: string,
  path: string,
): Promise<'no-file' | 'not-rewritten' | 'batch-not-named' | undefined> {
  const text = await read(root, path);
  if (text === undefined) return 'no-file';
  const before = (await startKept(root, batch)).documents?.[path];
  const from = await startedFrom(root, batch);
  const isSame =
    before === undefined ? !from || (await isAsIn(root, from, path)) : before === (await markOf(root, path));
  if (isSame) return 'not-rewritten';
  return isNamedIn(text, batch) ? undefined : 'batch-not-named';
}
