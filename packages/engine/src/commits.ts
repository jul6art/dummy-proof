import { parse } from 'yaml';
import { fileOf } from './checklist.ts';
import { read } from './files.ts';
import { isCommit } from './forms.ts';
import { type Project, readSheet } from './project.ts';
import { checkName } from './state.ts';
import { git } from './tree.ts';

/** Why a project is not pushed: its identity sheet says never, or its repository has nowhere to push to. */
export type NoPush = 'never' | 'no-remote';

export async function noPushOf({ root }: Pick<Project, 'root'>): Promise<NoPush | undefined> {
  const { push } = await readSheet(root);
  // Written in another way, by hand, it is not a go-ahead.
  if (push !== undefined && push !== 'each-batch' && push !== 'on-request') return 'never';
  return (await git(root, 'remote'))?.trim() ? undefined : 'no-remote';
}

/** Whether a text has the name of a batch, and not the one of another batch that has it inside. */
export const isNamedIn = (text: string, batch: string): boolean =>
  new RegExp(`(?<![\\w-])${checkName(batch)}(?![\\w-])`, 'u').test(text);

export const headOf = async (root: string): Promise<string | undefined> =>
  (await git(root, 'rev-parse', '--verify', '-q', 'HEAD^{commit}'))?.trim() || undefined;

/** The commit that a batch was started from. It is written in its file: another computer knows it too. */
export async function startedFrom(root: string, batch: string): Promise<string | undefined> {
  const { from } = Object(parse((await read(root, fileOf({ batch }))) ?? '')) as { from?: unknown };
  return isCommit(from) ? from : undefined;
}

/** The project without what the engine writes at each step, that is never all committed. */
export const others: string[] = ['--', '.', ':(exclude).dummy-proof'];

/** The files that are not committed as they are, or nothing without a repository. */
export async function notCommitted(root: string): Promise<string[] | undefined> {
  const seen = await git(
    root,
    'status',
    '--porcelain',
    '-z',
    '--no-renames',
    '--untracked-files=all',
    ...others,
  );
  return seen
    ?.split('\0')
    .filter(Boolean)
    .map((line) => line.slice(3));
}

/** Why the commit of a batch is not there, or which one it is. */
export type Committed =
  | { commit: string }
  | { reason: 'no-repository' | 'no-commit' }
  | { reason: 'not-committed'; files: string[] }
  | { reason: 'batch-not-named' | 'not-pushed'; commit: string };

/**
 * The commit of the batch at work: all of the project is in it, it came after the batch had started, and its message names
 * the batch. When the identity sheet says that each batch is pushed, it is there too, as far as this computer knows.
 */
export async function commitOf(root: string, batch: string): Promise<Committed> {
  const left = await notCommitted(root);
  if (!left) return { reason: 'no-repository' };
  if (left.length > 0) return { reason: 'not-committed', files: left.slice(0, 5) };
  const [commit = '', message = ''] =
    (await git(root, '-c', 'log.showSignature=false', 'log', '-1', '--format=%H%x00%B'))?.split('\0') ?? [];
  if (!commit || commit === (await startedFrom(root, batch))) return { reason: 'no-commit' };
  if (!isNamedIn(message, batch)) return { reason: 'batch-not-named', commit };
  const { push } = await readSheet(root);
  if (push !== 'each-batch' || (await noPushOf({ root }))) return { commit };
  const there = await git(root, 'for-each-ref', '--count=1', `--contains=${commit}`, 'refs/remotes');
  return there?.trim() ? { commit } : { reason: 'not-pushed', commit };
}

/** The version that is tagged on the last commit, by its number, or nothing. */
export async function versionOf(root: string): Promise<string | undefined> {
  const tags = await git(root, 'tag', '--points-at', 'HEAD', '--sort=v:refname');
  return tags
    ?.split('\n')
    .flatMap((tag) => /^v?(\d+\.\d+(?:\.\d+)*(?:[-+][\w.+-]+)?)$/i.exec(tag.trim())?.[1] ?? [])
    .at(-1);
}

/** Whether a text says the number of a version, and not of another one that has it inside. A badge writes `-` twice. */
export function saysVersion(text: string, version: string): boolean {
  const words = version.replace(/[.+]/g, '\\$&').replaceAll('-', '--?');
  return new RegExp(`(?<![\\d.])${words}(?![\\d+]|\\.\\d|--?(?:alpha|beta|rc|pre|dev)\\b)`, 'iu').test(text);
}

const tags = 'refs/tags/dummy-proof/batch-';

/** Marks the commit of a batch, on this computer: it is what the person can return to. */
export async function mark(root: string, batch: string): Promise<void> {
  const commit = await headOf(root);
  // Without the settings of the person that sign a tag, and that would ask for their key.
  if (commit) await git(root, 'update-ref', `${tags}${checkName(batch)}`, commit);
}

/** The commits of the batches that are marked, from the last one to the first. */
export async function marked(root: string): Promise<{ batch: string; commit: string }[]> {
  const [refs, commits] = await Promise.all([
    git(root, 'for-each-ref', '--format=%(refname) %(objectname)', `${tags}*`),
    git(root, 'rev-list', '--first-parent', 'HEAD'),
  ]);
  const order = new Map(commits?.split('\n').map((commit, i) => [commit, i]));
  return (refs?.split('\n') ?? [])
    .map((line) => line.split(' '))
    .flatMap(([ref = '', commit = '']) =>
      order.has(commit) ? [{ batch: ref.slice(tags.length), commit }] : [],
    )
    .sort((one, other) => (order.get(one.commit) ?? 0) - (order.get(other.commit) ?? 0));
}

/** Whether a file is the one of a commit. */
export async function isAsIn(root: string, commit: string, path: string): Promise<boolean> {
  const [before, now] = await Promise.all([
    git(root, 'rev-parse', '--verify', '-q', `${commit}:./${path}`),
    git(root, 'hash-object', '--', path),
  ]);
  return before === now;
}

/** The names of the files that are not as they were in a commit, the ones that are gone too. */
export async function changedSince(root: string, commit: string): Promise<string[] | undefined> {
  const [changed, added] = await Promise.all([
    git(root, 'diff', '--name-only', '-z', '--no-renames', '--no-ext-diff', '--relative', commit, '--', '.'),
    git(root, 'ls-files', '-z', '--others', '--exclude-standard'),
  ]);
  if (changed === undefined || added === undefined) return undefined;
  return [...new Set(`${changed}\0${added}`.split('\0').filter(Boolean))].sort();
}

/** Puts the files of the project back as they were in a commit, all but what the engine keeps, and what is to stay. */
export async function restore(root: string, commit: string, stays: string[] = []): Promise<boolean> {
  const left = stays.map((path) => `:(exclude,literal)${path}`);
  const done = await git(root, 'restore', `--source=${commit}`, '--staged', '--worktree', ...others, ...left);
  return done !== undefined;
}

const stashed = async (root: string): Promise<string | undefined> =>
  (await git(root, 'rev-parse', '--verify', '-q', 'refs/stash'))?.trim() || undefined;

/**
 * Puts what is not committed in the stash, but what is to stay, and gives its name there: an empty one when there was
 * nothing. Without a name, git did not do it.
 */
export async function stash(root: string, name: string, stays: string[] = []): Promise<string | undefined> {
  const leaves = (await notCommitted(root))?.filter((path) => !stays.includes(path));
  if (!leaves) return undefined;
  if (leaves.length === 0) return '';
  const before = await stashed(root);
  const left = stays.map((path) => `:(exclude,literal)${path}`);
  await git(root, 'stash', 'push', '-q', '--include-untracked', '-m', name, ...others, ...left);
  const now = await stashed(root);
  const isOver = (await notCommitted(root))?.every((path) => stays.includes(path));
  return now === before || !isOver ? undefined : now;
}

/** Puts back what was stashed. What does not go back by itself stays in the stash. */
export async function unstash(root: string, work: string): Promise<boolean> {
  if (!work) return true;
  if ((await git(root, 'stash', 'apply', '-q', work)) === undefined) return false;
  const index = (await git(root, 'stash', 'list', '--format=%H'))?.split('\n').indexOf(work) ?? -1;
  // It is in the project now: one that stays would only be in the way.
  if (index >= 0) await git(root, 'stash', 'drop', '-q', `stash@{${index}}`);
  return true;
}
