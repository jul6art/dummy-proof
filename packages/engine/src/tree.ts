import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readdir, readlink } from 'node:fs/promises';
import { join, posix, relative, sep } from 'node:path';
import { inside } from './files.ts';

const digest = (content: string): string => createHash('sha256').update(content).digest('hex');

/** The mark of a file, whatever its size. */
export async function digestOf(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

/** The answer of git, or nothing when it has none to give: no git, or no repository here. */
export function git(root: string, ...args: string[]): Promise<string | undefined> {
  // A program started by git itself inherits variables that name another repository.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  return new Promise((done) => {
    execFile(
      'git',
      // A setting of the repository can name a program to run each time: reading a project runs nothing of it.
      ['-c', 'core.fsmonitor=false', ...args],
      { cwd: root, env, maxBuffer: 256 * 1024 * 1024, windowsHide: true },
      (error, printed) => done(error ? undefined : printed),
    );
  });
}

/** The files of the repository of a folder: the ones git knows, and the ones it could. */
async function listed(folder: string): Promise<string[] | undefined> {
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

const isUnder = (path: string, folder: string) =>
  folder === '.' || path === folder || path.startsWith(`${folder}/`);

/** Written by a system in every folder it opens. */
const litter = ['.DS_Store', 'Thumbs.db', 'desktop.ini'];

/** The files at these paths, and the ones under them when they are folders. Git may not know them. */
export async function filesAt(root: string, paths: string[]): Promise<string[]> {
  const files: string[] = [];
  for (const path of paths) {
    const name = await nameOf(root, path);
    const found = await lstat(join(root, name)).catch(() => undefined);
    if (found && !found.isDirectory()) files.push(name);
    if (!found?.isDirectory()) continue;
    for (const entry of await readdir(join(root, name), { recursive: true, withFileTypes: true })) {
      if (entry.isDirectory() || litter.includes(entry.name)) continue;
      files.push(await nameOf(root, join(entry.parentPath, entry.name)));
    }
  }
  return files;
}

/** Written along the way, by the engine or for the next session: no test reads them. */
const aside = [
  '.dummy-proof',
  'docs/history.md',
  'docs/specs.md',
  'docs/adr',
  'docs/handoff.md',
  'docs/workarounds.md',
];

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
