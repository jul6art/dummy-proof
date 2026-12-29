// The files of a project, for somebody who looks at them: what has changed, since when, and what each one says. Nothing is
// written here, and nothing that a repository names is run: see git.ts.
import { lstat, readdir, readlink } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { headOf, marked, others, startedFrom } from './commits.ts';
import { plain } from './ends.ts';
import { EngineError } from './errors.ts';
import { inside, readBytes } from './files.ts';
import { eachBlob, git } from './git.ts';
import { imageTypeOf } from './images.ts';
import type { Project } from './project.ts';
import { isNeverThere, isSecretFile, looksSecret } from './secrets.ts';
import { smallIn } from './small.ts';
import { findState, placeAtWork } from './state.ts';
import { listed } from './tree.ts';

/** Past it, a text is not one that somebody reads here. */
const longestText = 1024 * 1024;
const heaviestImage = 20 * 1024 * 1024;
/** Past them, the list is cut, and says so. */
const mostFiles = 50_000;
const mostWalked = 5_000;
/** The files that git does not know are read for their lines to be counted: no more of them than that. */
const mostCounted = 300;
const mostClosed = 30;

/** Since when: the start of the batch at work, the last commit, or a batch that is over and that is looked at again. */
export interface Since {
  /** What it is asked by. */
  key: string;
  kind: 'batch' | 'commit' | 'closed';
  batch?: string;
  /** What the person knows a small batch by. */
  title?: string;
}

export interface FileChanged {
  path: string;
  how: 'new' | 'gone' | 'changed';
  /** The lines that came and went. Not said for what is no text, or too long to be counted. */
  added?: number;
  removed?: number;
}

export interface FilesSeen {
  /** None without a repository: nobody knows what has changed. */
  choices: Since[];
  since?: string;
  changed: FileChanged[];
  /** All of them, but what git leaves out. */
  all: string[];
  isCut: boolean;
  /** What the files are compared with: a commit of the agent changes it, and none of the files. */
  base?: string;
  /** The mark of the file that is open: another one says that it has changed since it was read. */
  stamp?: string;
}

export interface FileSeen {
  path: string;
  /**
   * `keys`: it keeps some, and is shown when the person says so. `link`: what it leads to is said, and not followed. `none`:
   * it is not there any more, or is none of the files that are listed.
   */
  kind: 'text' | 'image' | 'other' | 'heavy' | 'link' | 'keys' | 'none';
  /** The text as it was. Not there for a file that is new, or without anything to compare it to. */
  before?: string;
  /** The text as it is. Not there for a file that is gone. */
  now?: string;
  /** An image: which of the two there is to see. A drawing written as a text has both, its text and its image. */
  images?: { before: boolean; now: boolean };
  leadsTo?: string;
  bytes?: number;
  base?: string;
  stamp?: string;
}

/** From a commit, or from nothing, to another one, or to the files as they are. */
interface Span extends Since {
  from?: string;
  to?: string;
}

async function spansOf({ root }: Project): Promise<Span[]> {
  const [head, state, closed, small] = await Promise.all([
    headOf(root),
    findState(root).catch(() => undefined),
    marked(root),
    smallIn(root).catch(() => new Map()),
  ]);
  const place = state && placeAtWork(state);
  const batch = place && 'batch' in place ? place.batch : undefined;
  const named = (id: string) => ({ batch: id, ...(small.has(id) ? { title: small.get(id).title } : {}) });
  const spans: Span[] = [];
  if (batch !== undefined) {
    const from = (await startedFrom(root, batch).catch(() => undefined)) ?? head;
    spans.push({ key: 'batch', kind: 'batch', ...named(batch), ...(from ? { from } : {}) });
  }
  spans.push({ key: 'commit', kind: 'commit', ...(head ? { from: head } : {}) });
  for (const { batch: id, commit } of closed.slice(0, mostClosed)) {
    if (id === batch) continue;
    const from = (await startedFrom(root, id).catch(() => undefined)) ?? `${commit}^`;
    spans.push({ key: `closed:${id}`, kind: 'closed', ...named(id), from, to: commit });
  }
  return spans;
}

/** A commit that is not there any more, or that has none before it, is nothing to compare with. */
async function known(root: string, span: Span): Promise<Span> {
  if (!span.from) return span;
  const from = (await git(root, 'rev-parse', '--verify', '-q', `${span.from}^{commit}`))?.trim();
  const { from: _, ...rest } = span;
  return from ? { ...rest, from } : rest;
}

const split = (said: string | undefined): string[] => said?.split('\0').filter(Boolean) ?? [];

/** Git gives the folder of another repository that is inside, and nothing of what is there. */
const isFile = (name: string): boolean => !name.endsWith('/');

/** Whether bytes are no text, the way git tells it. */
const isBinary = (bytes: Buffer): boolean => bytes.subarray(0, 8_000).includes(0);

const linesIn = (bytes: Buffer): number => {
  let count = bytes.length > 0 && bytes.at(-1) !== 10 ? 1 : 0;
  for (let at = bytes.indexOf(10); at >= 0; at = bytes.indexOf(10, at + 1)) count++;
  return count;
};

/** The files that git does not know, each one with its lines when it is a text. */
async function counted(root: string, names: string[]): Promise<FileChanged[]> {
  const all: FileChanged[] = names.map((path) => ({ path, how: 'new' }));
  for (let i = 0; i < Math.min(all.length, mostCounted); i += 32) {
    await Promise.all(
      all.slice(i, Math.min(i + 32, mostCounted)).map(async (one) => {
        const bytes = await readBytes(root, one.path, longestText).catch(() => undefined);
        if (bytes && !isBinary(bytes)) Object.assign(one, { added: linesIn(bytes), removed: 0 });
      }),
    );
  }
  return all;
}

async function changedIn(root: string, { from, to }: Span): Promise<FileChanged[]> {
  const ofGit = async (...how: string[]) => split(await git(root, 'ls-files', '-z', ...how, ...others));
  if (!from) {
    if (to) {
      const names = split(await git(root, 'ls-tree', '-r', '-z', '--name-only', to));
      return names.map((path) => ({ path, how: 'new' }));
    }
    return counted(root, (await ofGit('--cached', '--others', '--exclude-standard')).filter(isFile));
  }
  const how = ['-z', '--no-renames', '--relative', from, ...(to ? [to] : []), ...others];
  const [counts, hows, unknown] = await Promise.all([
    git(root, 'diff', '--numstat', ...how),
    git(root, 'diff', '--name-status', ...how),
    to ? [] : ofGit('--others', '--exclude-standard'),
  ]);
  const files = new Map<string, FileChanged>();
  const words = split(hows);
  for (let i = 0; i + 1 < words.length; i += 2) {
    const [sign = '', path = ''] = words.slice(i, i + 2);
    files.set(path, { path, how: sign === 'A' ? 'new' : sign === 'D' ? 'gone' : 'changed' });
  }
  for (const line of split(counts)) {
    const [, added, removed, path = ''] = /^(\d+)\t(\d+)\t(.+)$/s.exec(line) ?? [];
    const file = files.get(path);
    if (file) Object.assign(file, { added: Number(added), removed: Number(removed) });
  }
  for (const one of await counted(root, unknown.filter(isFile))) {
    // Taken out of git, and still on the disk: it is there.
    files.set(one.path, files.has(one.path) ? { path: one.path, how: 'changed' } : one);
  }
  return [...files.values()].sort((one, other) => (one.path < other.path ? -1 : 1));
}

/** The files of a folder without a repository, the ones near its root first: nobody says there what is to be left out. */
async function walked(root: string): Promise<{ all: string[]; isCut: boolean }> {
  const all: string[] = [];
  for (let folders = ['']; folders.length > 0; ) {
    const next: string[] = [];
    for (const folder of folders) {
      const entries = await readdir(join(root, folder), { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (entry.name === '.git') continue;
        const path = `${folder}${entry.name}`;
        if (entry.isDirectory()) next.push(`${path}/`);
        else if (all.length < mostWalked) all.push(path);
        else return { all, isCut: true };
      }
    }
    folders = next;
  }
  return { all, isCut: false };
}

/** A file by its own name, its folder followed: a link is itself, and never what it leads to. */
async function placeOf(root: string, path: string): Promise<string> {
  if (typeof path !== 'string' || path.includes('\0'))
    throw new EngineError('outside', `Not a path: ${JSON.stringify(path)}`);
  const at = resolve(root, path);
  return join(await inside(root, dirname(at)), basename(at));
}

async function stampOf(root: string, path: string): Promise<string | undefined> {
  const at = await placeOf(root, path).catch(() => undefined);
  const found = at && (await lstat(at, { bigint: true }).catch(() => undefined));
  return found ? [found.size, found.mtimeNs, found.ctimeNs, found.ino].join(' ') : undefined;
}

/** What a file was read from. A batch that is over does not change any more, whatever the file becomes. */
async function readFrom(
  root: string,
  path: string | undefined,
  span?: Span,
): Promise<{ base?: string; stamp?: string }> {
  const stamp = path === undefined || span?.to ? undefined : await stampOf(root, path);
  return {
    ...(span ? { base: `${span.from ?? ''}..${span.to ?? ''}` } : {}),
    ...(stamp === undefined ? {} : { stamp }),
  };
}

/**
 * The files of a project, and the ones that have changed. Asked for nothing, it is since the start of the batch at work, or
 * since the last commit. When all is committed, it is the last batch that is over: that is when somebody comes to read it.
 */
export async function filesOf(project: Project, since?: string, open?: string): Promise<FilesSeen> {
  const { root } = project;
  const names = await listed(root);
  if (!names) return { choices: [], changed: [], ...(await walked(root)), ...(await readFrom(root, open)) };
  const spans = await spansOf(project);
  const asked = spans.find(({ key }) => key === since);
  let span = await known(root, asked ?? (spans[0] as Span));
  // Before the list: one that is written meanwhile is another one the next time.
  let from = await readFrom(root, open, span);
  let changed = await changedIn(root, span);
  const last = spans.find(({ kind }) => kind === 'closed');
  if (!asked && span.kind === 'commit' && changed.length === 0 && last) {
    span = await known(root, last);
    from = await readFrom(root, open, span);
    changed = await changedIn(root, span);
  }
  // Git still knows one that has just been deleted.
  const deleted = new Set(split(await git(root, 'ls-files', '-z', '--deleted')));
  const all = [...new Set(names.filter((name) => isFile(name) && !deleted.has(name)))];
  return {
    choices: spans.map(({ from: _, to: __, ...choice }) => choice),
    since: span.key,
    changed: changed.slice(0, mostFiles),
    all: all.slice(0, mostFiles),
    isCut: all.length > mostFiles || changed.length > mostFiles,
    ...from,
  };
}

/** How many files the batch at work has changed, or are not committed. */
export async function countChanged(project: Project): Promise<number> {
  const [span] = await spansOf(project);
  if (!span || (await listed(project.root)) === undefined) return 0;
  return (await changedIn(project.root, await known(project.root, span))).length;
}

/** One side of a file. `bytes` is not there for one that is too heavy. */
interface Side {
  size: number;
  bytes?: Buffer;
}

const mostOf = (path: string): number =>
  /\.(png|jpe?g|gif|webp|avif|bmp|ico)$/i.test(path) ? heaviestImage : longestText;

async function sideAt(root: string, commit: string, path: string): Promise<Side | undefined> {
  const name = (await git(root, 'rev-parse', '--verify', '-q', `${commit}:./${path}`))?.trim();
  const size = name ? Number(await git(root, 'cat-file', '-s', name)) : Number.NaN;
  if (!name || Number.isNaN(size)) return undefined;
  if (size > mostOf(path)) return { size };
  let side: Side | undefined;
  await eachBlob(root, [name], mostOf(path), (_, bytes) => {
    side = { size, bytes };
  });
  return side;
}

async function sideNow(root: string, path: string): Promise<Side | undefined> {
  const found = await lstat(await placeOf(root, path)).catch(() => undefined);
  if (!found?.isFile()) return undefined;
  if (found.size > mostOf(path)) return { size: found.size };
  const bytes = await readBytes(root, path, mostOf(path));
  return bytes && { size: bytes.length, bytes };
}

/** Whether a file is one of the lists: what git leaves out is not read, whatever is asked. */
async function isListed(root: string, path: string): Promise<boolean> {
  const how = ['--cached', '--others', '--exclude-standard', '--', `:(literal)${path}`];
  if (split(await git(root, 'ls-files', '-z', ...how)).includes(path)) return true;
  // Without a repository, nobody says what is left out.
  return (await listed(root)) === undefined;
}

async function sidesOf(
  project: Project,
  path: string,
  since: string | undefined,
): Promise<{ before?: Side; now?: Side; span?: Span }> {
  const { root } = project;
  await placeOf(root, path);
  const asked = (await spansOf(project)).find(({ key }) => key === since);
  const span = asked && (await known(root, asked));
  const [before, now] = await Promise.all([
    span?.from ? sideAt(root, span.from, path) : undefined,
    span?.to
      ? sideAt(root, span.to, path)
      : isListed(root, path).then((is) => (is ? sideNow(root, path) : undefined)),
  ]);
  return { ...(before ? { before } : {}), ...(now ? { now } : {}), ...(span ? { span } : {}) };
}

const isDrawing = (path: string): boolean => /\.svg$/i.test(path);
/** The same words for git and for the disk, that can end their lines in another way. */
const textOf = (bytes: Buffer): string => plain(bytes.toString('utf8').replace(/^\ufeff/, ''));

/** What a file says, and what it said. `isShown`: the person wants to see one that keeps keys. */
export async function fileSeen(
  project: Project,
  path: string,
  { since, isShown = false }: { since?: string; isShown?: boolean } = {},
): Promise<FileSeen> {
  const { root } = project;
  const { before, now, span } = await sidesOf(project, path, since);
  const seen = { path, ...(await readFrom(root, path, span)) };
  if (!span?.to && (await isListed(root, path))) {
    const at = await placeOf(root, path);
    if ((await lstat(at).catch(() => undefined))?.isSymbolicLink())
      return { ...seen, kind: 'link', leadsTo: await readlink(at) };
  }
  const main = now ?? before;
  if (!main) return { ...seen, kind: 'none' };
  const about = { ...seen, bytes: main.size };
  const sides = [before, now].filter((side) => side !== undefined);
  if (sides.some(({ bytes }) => bytes && imageTypeOf(bytes)))
    return { ...about, kind: 'image', images: { before: Boolean(before?.bytes), now: Boolean(now?.bytes) } };
  if (sides.some(({ bytes }) => !bytes)) return { ...about, kind: 'heavy' };
  if (sides.some(({ bytes }) => bytes && isBinary(bytes))) return { ...about, kind: 'other' };
  const texts = {
    ...(before?.bytes ? { before: textOf(before.bytes) } : {}),
    ...(now?.bytes ? { now: textOf(now.bytes) } : {}),
  };
  // Some are only named like a file of keys, as `secrets.ts`: their lines say it.
  const isOfKeys = isNeverThere(path) || (isSecretFile(path) && Object.values(texts).some(looksSecret));
  if (isOfKeys && !isShown) return { ...about, kind: 'keys' };
  return {
    ...about,
    kind: 'text',
    ...texts,
    ...(isDrawing(path) ? { images: { before: Boolean(before), now: Boolean(now) } } : {}),
  };
}

/** The bytes of an image, as it is or as it was, and what it is. Nothing for what is no image. */
export async function imageSeen(
  project: Project,
  path: string,
  side: 'before' | 'now',
  since?: string,
): Promise<{ type: string; bytes: Buffer } | undefined> {
  const { bytes } = (await sidesOf(project, path, since))[side] ?? {};
  const type = bytes && (imageTypeOf(bytes) ?? (isDrawing(path) ? 'image/svg+xml' : undefined));
  return bytes && type ? { type, bytes } : undefined;
}

/** Where a file is on the disk, for the person to be shown it. A link is itself, and what git leaves out is not said. */
export async function whereIs({ root }: Project, path: string): Promise<string | undefined> {
  const at = await placeOf(root, path);
  if (!(await isListed(root, path))) return undefined;
  return (await lstat(at).catch(() => undefined)) ? at : undefined;
}
