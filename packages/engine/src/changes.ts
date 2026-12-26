import type { BoxTemplate } from './checklist.ts';
import { changedSince, isAsIn, isNamedIn, startedFrom } from './commits.ts';
import { inside, read, write } from './files.ts';
import type { Project } from './project.ts';
import { isSecretFile } from './secrets.ts';
import { checkName } from './state.ts';
import { digestOf, filesCovered, git, isCovered, treeOf } from './tree.ts';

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

/**
 * The names of the files that the batch has changed. On another computer, nobody kept them as they were: the commit it was
 * started from says it. Without one, nobody knows.
 */
async function namesOf(root: string, batch: string, from: string | undefined): Promise<string[] | undefined> {
  const [text, files] = [await read(root, startOf(batch), longestStart), await filesCovered(root)];
  if (!files) return undefined;
  if (!text) return from ? (await changedSince(root, from))?.filter(isCovered) : undefined;
  const start = Object(JSON.parse(text)) as { files?: Record<string, string> };
  const before = new Map(Object.entries(Object(start.files) as Record<string, string>));
  const now = await treeOf(root, files);
  return [...new Set([...before.keys(), ...now.keys()])]
    .filter((path) => before.get(path) !== now.get(path))
    .sort();
}

/** What the batch has changed: the names of the files, and the lines of the ones git knew when it started. */
export async function changedBy(root: string, batch: string): Promise<Changes> {
  const from = await startedFrom(root, batch);
  const changed = await namesOf(root, batch, from);
  if (!changed) return { changed: null };
  const shown = changed.filter((path) => !isSecretFile(path)).map((path) => `:(literal)${path}`);
  if (!from || shown.length === 0) return { changed };
  // No program that the repository names runs here.
  const given = ['diff', '--no-ext-diff', '--no-textconv', '--no-color', from, '--', ...shown];
  const diff = (await git(root, ...given)) ?? '';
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
  const start = Object(JSON.parse((await read(root, startOf(batch), longestStart)) ?? '{}'));
  const before = Object(start.documents)[path];
  const from = await startedFrom(root, batch);
  const isSame =
    before === undefined ? !from || (await isAsIn(root, from, path)) : before === (await markOf(root, path));
  if (isSame) return 'not-rewritten';
  return isNamedIn(text, batch) ? undefined : 'batch-not-named';
}
