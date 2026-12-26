import type { BoxTemplate } from './checklist.ts';
import { inside, read, write } from './files.ts';
import type { Project } from './project.ts';
import { isSecretFile } from './secrets.ts';
import { checkName } from './state.ts';
import { digestOf, filesCovered, git, treeOf } from './tree.ts';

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

/**
 * Whether a file is the one of the last commit. A batch has only one, at its end: where nobody knows how it started, this
 * says what it has not changed. Without git nobody can say, and it is the same.
 */
export const isAsCommitted = async (root: string, path: string): Promise<boolean> =>
  !(await git(root, 'status', '--porcelain', '--', `:(literal)${path}`))?.trim();

export const markOf = async (root: string, path: string): Promise<string | null> =>
  digestOf(await inside(root, path)).catch(() => null);

/** Keeps the files as they are when a batch starts: what it changed is known from there. */
export async function keepStart({ root }: Project, batch: string, boxes: BoxTemplate[] = []): Promise<void> {
  const files = await filesCovered(root);
  if (!files) return;
  const commit = (await git(root, 'rev-parse', '--verify', 'HEAD'))?.trim();
  const documents: Record<string, string | null> = {};
  for (const path of written(boxes)) documents[path] = await markOf(root, path);
  const start = {
    ...(commit ? { commit } : {}),
    files: Object.fromEntries(await treeOf(root, files)),
    documents,
  };
  await write(root, startOf(batch), JSON.stringify(start), longestStart);
}

/**
 * What the batch has changed: the names of the files, and the lines of the ones git knew when it started. Nothing when
 * nobody knows: it was started on another computer.
 */
export async function changedBy(root: string, batch: string): Promise<Changes> {
  const [text, files] = [await read(root, startOf(batch), longestStart), await filesCovered(root)];
  if (!text || !files) return { changed: null };
  const start = Object(JSON.parse(text)) as { commit?: unknown; files?: Record<string, string> };
  const before = new Map(Object.entries(Object(start.files) as Record<string, string>));
  const now = await treeOf(root, files);
  const changed = [...new Set([...before.keys(), ...now.keys()])]
    .filter((path) => before.get(path) !== now.get(path))
    .sort();
  const shown = changed.filter((path) => !isSecretFile(path)).map((path) => `:(literal)${path}`);
  if (typeof start.commit !== 'string' || !/^[0-9a-f]{40,64}$/.test(start.commit) || shown.length === 0)
    return { changed };
  // No program that the repository names runs here.
  const given = ['diff', '--no-ext-diff', '--no-textconv', '--no-color', start.commit, '--', ...shown];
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
 * Why a document does not speak of the batch: it is the one of the batch before. On another computer nobody knows how it
 * was when the batch started, and the last commit says it: a batch has only one, at its end.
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
  const isSame =
    before === undefined ? await isAsCommitted(root, path) : before === (await markOf(root, path));
  if (isSame) return 'not-rewritten';
  // Its name, and not the one of another batch that has it inside.
  const isNamed = new RegExp(`(?<![\\w-])${checkName(batch)}(?![\\w-])`, 'u').test(text);
  return isNamed ? undefined : 'batch-not-named';
}
