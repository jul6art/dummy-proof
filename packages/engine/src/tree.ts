import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readdir, readlink } from 'node:fs/promises';
import { devNull } from 'node:os';
import { join, matchesGlob, posix, relative, resolve, sep } from 'node:path';
import { unlessOutside } from './errors.ts';
import { inside, isIn } from './files.ts';

const digest = (content: string): string => createHash('sha256').update(content).digest('hex');

/** The mark of a file, whatever its size. */
export async function digestOf(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

/** The answer of git, or nothing when it has none to give: no git, or no repository here. */
export const git = (root: string, ...args: string[]): Promise<string | undefined> => gitWith({}, root, args);

/** The same, with variables of its own: a hook of git is given the index of the commit that is being made. */
export function gitWith(
  own: Record<string, string>,
  root: string,
  args: string[],
): Promise<string | undefined> {
  // A program started by git itself inherits variables that name another repository.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  return new Promise((done) => {
    execFile(
      'git',
      // The repository can name programs to run each time, by a setting or by its hooks: reading a project runs nothing
      // of it.
      ['-c', 'core.fsmonitor=false', '-c', `core.hooksPath=${devNull}`, ...args],
      {
        cwd: root,
        env: { ...env, ...own, GIT_OPTIONAL_LOCKS: '0' },
        maxBuffer: 256 * 1024 * 1024,
        windowsHide: true,
      },
      (error, printed) => done(error ? undefined : printed),
    );
  });
}

/** The files of the repository of a folder: the ones git knows, and the ones it could. */
export async function listed(folder: string): Promise<string[] | undefined> {
  const names = await git(folder, 'ls-files', '-z', '--cached', '--others', '--exclude-standard');
  // An empty submodule gives itself.
  return names?.split('\0').filter((name) => name && posix.normalize(name) !== './');
}

/** What was read of a file, for as long as nothing says that it changed. */
const known = new Map<string, { stamp: string; print: string }>();

async function printOfFile(path: string): Promise<string> {
  try {
    const found = await lstat(path, { bigint: true });
    if (found.isSymbolicLink()) return `link ${await readlink(path)}`;
    if (found.isDirectory()) {
      // A repository inside this one: git gives its folder, and nothing of what is there.
      const files = await listed(path);
      return files ? `folder ${printOf(await treeOf(path, files))}` : 'other';
    }
    if (!found.isFile()) return 'other';
    const stamp = [found.size, found.mtimeNs, found.ctimeNs, found.ino].join(' ');
    const before = known.get(path);
    if (before?.stamp === stamp) return before.print;
    const print = `${found.mode & 0o100n ? 'run' : 'file'} ${await digestOf(path)}`;
    // Written an instant ago, it can change again without its date saying so.
    if (Date.now() - Number(found.ctimeMs) > 2_000) known.set(path, { stamp, print });
    return print;
  } catch {
    known.delete(path);
    return 'gone';
  }
}

/** What was read of a file, to be kept: its mark, and its dates when they can be trusted. */
export type Seen = [print: string, stamp?: string];

export function recall(root: string, tree: Tree): Record<string, Seen> {
  const seen = [...tree].map(([name, print]): [string, Seen] => {
    const one = known.get(join(root, name));
    return [name, one?.print === print ? [print, one.stamp] : [print]];
  });
  return Object.fromEntries(seen);
}

/** Takes back what was kept: a file whose dates are the same is not read again. */
export function remember(root: string, seen: Record<string, Seen>): void {
  for (const [name, [print, stamp]] of Object.entries(seen)) {
    const at = join(root, name);
    if (stamp && !known.has(at)) known.set(at, { print, stamp });
  }
}

/** The files of a project, each with the mark of its content. */
export type Tree = Map<string, string>;

export async function treeOf(root: string, paths: string[]): Promise<Tree> {
  const tree: Tree = new Map();
  const sorted = [...new Set(paths)].sort();
  for (let i = 0; i < sorted.length; i += 64) {
    const some = sorted.slice(i, i + 64);
    const prints = await Promise.all(some.map((path) => printOfFile(join(root, path))));
    for (const [j, path] of some.entries()) tree.set(path, prints[j] ?? '');
  }
  return tree;
}

export const printOf = (tree: Tree): string => digest(JSON.stringify([...tree]));

/** A path as git writes it: from the root of the project, and with the same slash everywhere. */
export async function nameOf(root: string, path: string): Promise<string> {
  return posix.normalize(
    relative(root, await inside(root, path))
      .split(sep)
      .join('/'),
  );
}

export const isUnder = (path: string, folder: string): boolean =>
  folder === '.' || path === folder || path.startsWith(`${folder}/`);

/** Where a system does not tell capitals apart, neither do the rules. */
export const folded = (text: string): string =>
  process.platform === 'win32' || process.platform === 'darwin' ? text.toLowerCase() : text;

/** Whether a file is one of a pattern, or in a folder. */
export function isOne(name: string, pattern: string): boolean {
  const [one, wanted] = [folded(name), folded(pattern)];
  // A pattern leaves out the names that start with a dot. A folder does not.
  return isUnder(one, wanted.replace(/\/(\*\*)?$/, '')) || matchesGlob(one, wanted);
}

/** Written by a system in every folder it opens. */
const litter = ['.DS_Store', 'Thumbs.db', 'desktop.ini'];
/** What an editor keeps for itself, there too. */
const editors = ['.idea', '.vscode'];

/** What the tools of the person leave in a project without being asked. */
export const isLitter = (name: string): boolean =>
  name.split('/').some((part) => litter.includes(part) || editors.includes(part)) || /\.sw[op]$/.test(name);

/**
 * The files at these paths, and the ones under them when they are folders. Git may not know them. A link that leaves
 * the project is refused, unless the caller wants it by its own name: it is one file, and nothing of what it leads to.
 */
export async function filesAt(
  root: string,
  paths: string[],
  { withLinks = false }: { withLinks?: boolean } = {},
): Promise<string[]> {
  const files: string[] = [];
  const leaves = (path: string) => (error: unknown) => {
    if (!withLinks || !isIn(root, resolve(root, path))) throw error;
    unlessOutside(error);
    files.push(relative(root, resolve(root, path)).split(sep).join('/'));
  };
  for (const path of paths) {
    const name = await nameOf(root, path).catch(leaves(path));
    if (name === undefined) continue;
    const found = await lstat(join(root, name)).catch(() => undefined);
    if (found && !found.isDirectory()) files.push(name);
    if (!found?.isDirectory()) continue;
    for (const entry of await readdir(join(root, name), { recursive: true, withFileTypes: true })) {
      if (entry.isDirectory() || litter.includes(entry.name)) continue;
      const at = join(entry.parentPath, entry.name);
      const real = await nameOf(root, at).catch(leaves(at));
      if (real !== undefined) files.push(real);
    }
  }
  return files;
}

/** Written along the way, by the engine or for the next session: no test reads them. */
const aside = [
  '.dummy-proof',
  'docs/history.md',
  'docs/brief',
  'docs/market.md',
  'docs/specs.md',
  'docs/adr',
  'docs/corrections',
  'docs/handoff.md',
  'docs/workarounds.md',
];

export const isCovered = (path: string): boolean => !aside.some((folder) => isUnder(path, folder));

/**
 * The files a run depends on, as git knows them: all of them, or the ones under the given paths. The ones git
 * ignores are not there: they are built from the others.
 */
export async function filesCovered(
  root: string,
  covers: string[] = [],
  except: string[] = [],
): Promise<string[] | undefined> {
  const names = (paths: string[]) => Promise.all(paths.map((path) => nameOf(root, path)));
  const [wanted, unwanted] = [await names(covers), [...aside, ...(await names(except))]];
  return (await listed(root))
    ?.filter((path) => !unwanted.some((folder) => isUnder(path, folder)))
    .filter((path) => wanted.length === 0 || wanted.some((folder) => isUnder(path, folder)));
}
