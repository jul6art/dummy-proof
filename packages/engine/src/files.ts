import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { type BigIntStats, constants, type Stats } from 'node:fs';
import {
  type FileHandle,
  lstat,
  mkdir,
  open,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  truncate,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { parse } from 'yaml';
import { asBefore, plain } from './ends.ts';
import { EngineError } from './errors.ts';
import { hasChanged } from './shared.ts';

/** Far more than a state needs: past it, the file is something else. */
const longest = 1024 * 1024;
/** The files that only grow have years to do so. */
export const longestLines: number = 64 * longest;

const codeOf = (error: unknown) => (error as NodeJS.ErrnoException).code;
/** EBADF: it was removed between the instant when it was opened and the one when it was asked where it is. */
export const isHeld = (error: unknown): boolean =>
  ['EPERM', 'EACCES', 'EBUSY', 'EBADF'].includes(codeOf(error) ?? '');
/** Where Windows puts a file that is removed while somebody looks at it: its name leads there until they are done. */
const removed = /\\\$Extend\\\$Deleted\\/i;

/**
 * Looks at a file, or removes it. Windows says that it is not allowed for the instant when another program puts one in its
 * place, or reads it by itself: an antivirus, a backup.
 */
export async function whenFree<T>(look: () => Promise<T>): Promise<T> {
  for (let left = process.platform === 'win32' ? 10 : 0; ; left--) {
    try {
      return await look();
    } catch (error) {
      if (left === 0 || !isHeld(error)) throw error;
    }
    await pause(20);
  }
}

export function isIn(root: string, path: string): boolean {
  return path === root || path.startsWith(root.endsWith(sep) ? root : root + sep);
}

/**
 * A path under the name that Windows gives to what it leads to: the dots and the spaces at the end of a name count for
 * nothing there, and what follows a colon is a part of the same file. A rule on a name would be gone around with these.
 */
const asKept = (path: string): string =>
  process.platform === 'win32'
    ? path
        .split(sep)
        .map((part) =>
          /^[a-z]:$/i.test(part) ? part : part.replace(/:.*$/s, '').replace(/(?<=[^. ])[. ]+$/, ''),
        )
        .join(sep)
    : path;

/**
 * A path by its name under a folder, when it leads there. A disk can have another name: macOS has one for all that is the
 * person's, and Windows has one for what it shares. A folder is known by what it is, whatever it is called.
 */
export async function under(folder: string, path: string): Promise<string> {
  if (isIn(folder, path)) return path;
  const own = await stat(folder, { bigint: true }).catch(() => undefined);
  // Some disks number nothing, and some give one number twice: it was made at the same instant, too.
  if (!own?.ino) return path;
  const isIt = (it: BigIntStats) =>
    it.ino === own.ino && it.dev === own.dev && it.birthtimeNs === own.birthtimeNs;
  for (let at = path; ; at = dirname(at)) {
    const found = await stat(at, { bigint: true }).catch(() => undefined);
    if (found && isIt(found)) return join(folder, path.slice(at.length));
    if (at === dirname(at)) return path;
  }
}

/** Whether a path is in a folder, by whatever name. */
export const leadsIn = async (folder: string, path: string): Promise<boolean> =>
  isIn(folder, await under(folder, path));

/** The computer that a path asks on Windows, when it is not a disk of this one. */
function computerOf(path: string): string | undefined {
  if (process.platform !== 'win32' || !path.startsWith('\\\\')) return undefined;
  if (/^\\\\[?.]\\([a-z]:|volume\{[\w-]+\})(\\|$)/i.test(path)) return undefined;
  // The long way to write the same.
  const named = path.replace(/^\\\\[?.]\\unc\\/i, '\\\\');
  return named.split('\\', 3)[2]?.toLowerCase();
}

/**
 * Whether a path asks a computer that none of these are on. To look at it is to go online, and Windows signs the person in
 * there: whoever writes such a name in a file, or has the agent say it, would be told who they are.
 */
export const asksAnother = (path: string, near: string[]): boolean => {
  const computer = computerOf(resolve(path));
  return computer !== undefined && !near.some((one) => computerOf(resolve(one)) === computer);
};

/**
 * Where a path really leads, its links followed. It may not exist yet. Nothing for a link that leads nowhere, nor for a file
 * that macOS finds by its number: it is there, and nothing says where. Nor for one on another computer than what is `near`,
 * that the person chose: nobody looks.
 */
export async function follow(path: string, near: string[]): Promise<string | undefined> {
  if (asksAnother(path, near)) return undefined;
  const asked = asKept(path);
  // The part that exists can have links in it. The rest cannot.
  for (let [known, left] = [asked, 5]; left > 0; ) {
    try {
      const real = await whenFree(() => realpath(known));
      if (!removed.test(real)) return join(real, asked.slice(known.length));
    } catch (error) {
      // Under a file, there is nothing either. The two others are for what has no real name, and for links that turn round.
      if (!['ENOENT', 'ENOTDIR', 'EINVAL', 'ELOOP'].includes(String(codeOf(error)))) throw error;
    }
    const found = await lstat(known).catch(() => undefined);
    // Writing to what a link leads to would create it, wherever it is.
    if (found?.isSymbolicLink()) return undefined;
    // Otherwise it was created since, by another program: it is looked at again.
    if (found) {
      left--;
      await pause(2);
    } else known = dirname(known);
  }
  return undefined;
}

/** Where a path of the project really leads, its links followed. It may not exist yet. */
export async function inside(root: string, path: string): Promise<string> {
  if (typeof path !== 'string' || path.includes('\0')) {
    throw new EngineError('outside', `Not a path: ${JSON.stringify(path)}`);
  }
  const asked = asKept(resolve(root, path));
  const found = await follow(asked, [root]);
  const real = found && (await under(root, found));
  // What the engine keeps is never a link: it would write over a file of the person.
  if (!real || !isIn(root, real) || (real !== asked && isIn(join(root, '.dummy-proof'), asked))) {
    throw new EngineError('outside', `This path leaves the project: ${path}`);
  }
  return real;
}

/** Whether a path of the project goes through a link, wherever it leads. */
export async function isByLink(root: string, path: string): Promise<boolean> {
  let at = resolve(root, path);
  if (asksAnother(at, [root])) return true;
  while (at !== root && at !== dirname(at)) {
    if ((await lstat(at).catch(() => undefined))?.isSymbolicLink()) return true;
    at = dirname(at);
  }
  return at !== root;
}

/** Opens a file of the project, and nothing else: a pipe would wait for somebody to write to it. */
async function withFile<T>(
  root: string,
  path: string,
  { flags, most }: { flags: number; most: number },
  use: (file: FileHandle, size: number) => Promise<T>,
): Promise<T> {
  const handle = await whenFree(async () => open(await inside(root, path), flags | constants.O_NONBLOCK));
  try {
    const found = await handle.stat();
    if (found.isFile() && found.size <= most) return await use(handle, found.size);
  } finally {
    await handle.close();
  }
  throw new EngineError('damaged', `Not a file the engine writes: ${path}`);
}

/** Reads a text of the project, whatever its ends of lines. Nothing comes back when it is not there. */
export async function read(root: string, path: string, most?: number): Promise<string | undefined> {
  const text = await readAsIs(root, path, most);
  return text && plain(text);
}

/** The same, with its ends of lines: for a text of the person, that they see and that goes back where it was. */
export async function readAsIs(
  root: string,
  path: string,
  most: number = longest,
): Promise<string | undefined> {
  try {
    return await withFile(root, path, { flags: constants.O_RDONLY, most }, (file) => file.readFile('utf8'));
  } catch (error) {
    if (codeOf(error) === 'ENOENT') return undefined;
    throw error;
  }
}

/** The bytes of a file, whatever it holds. Nothing comes back when it is not there. */
export async function readBytes(root: string, path: string, most: number): Promise<Buffer | undefined> {
  try {
    return await withFile(root, path, { flags: constants.O_RDONLY, most }, (file) => file.readFile());
  } catch (error) {
    if (codeOf(error) === 'ENOENT') return undefined;
    throw error;
  }
}

/**
 * What a file of the engine says, or nothing when it is not there. One that is not even YAML, like after a merge, is
 * damaged as any other: its name tells the person which.
 */
export async function readYaml(root: string, path: string): Promise<unknown> {
  const text = await read(root, path);
  if (text === undefined) return undefined;
  try {
    return Object(parse(text));
  } catch {
    throw new EngineError('damaged', `Not a file of the engine any more: ${path}`);
  }
}

/** The end of a file that can be long, or nothing when it is not there. */
export async function endOf(root: string, path: string, most: number): Promise<string | undefined> {
  try {
    const any = { flags: constants.O_RDONLY, most: Number.POSITIVE_INFINITY };
    return await withFile(root, path, any, async (file, size) => {
      const end = Buffer.alloc(Math.min(size, most));
      await file.read(end, 0, end.length, size - end.length);
      return end.toString('utf8');
    });
  } catch (error) {
    if (codeOf(error) === 'ENOENT') return undefined;
    throw error;
  }
}

/** On Windows, a file cannot be replaced while an antivirus, an indexer or another reader looks at it. */
export async function replace(draft: string, file: string): Promise<void> {
  for (let left = 20; ; left--) {
    try {
      return await rename(draft, file);
    } catch (error) {
      if (left === 0 || !isHeld(error)) throw error;
    }
    await pause(50);
  }
}

/**
 * Writes beside, then moves: whatever happens, the file is the old one or the new one. Unchanged, it is left alone. It
 * keeps its ends of lines.
 */
export async function write(root: string, path: string, text: string, most: number = longest): Promise<void> {
  const before = await readAsIs(root, path, most);
  if (before !== undefined && (before === text || plain(before) === text)) return;
  const now = before === undefined ? text : asBefore(before, text);
  // It would not be read again.
  if (Buffer.byteLength(now) > most) throw new EngineError('damaged', `Too long to be written: ${path}`);
  await put(root, path, now);
}

/** Removes a file of the project, or a folder with all that it has. Where there is nothing, there is nothing to do. */
export async function remove(root: string, path: string): Promise<void> {
  const real = await inside(root, path);
  await whenFree(() => rm(real, { recursive: true, force: true }));
}

/** Writes an image, the same way. */
export async function writeImage(root: string, path: string, image: Uint8Array): Promise<void> {
  const before = await readFile(await inside(root, path)).catch(() => undefined);
  if (!before?.equals(image)) await put(root, path, image);
}

async function put(root: string, path: string, content: string | Uint8Array): Promise<void> {
  const file = await inside(root, path);
  await remember(root, path);
  await mkdir(dirname(file), { recursive: true });
  const draft = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(draft, content, { flag: 'wx' });
    await stillAlone();
    await replace(draft, file);
  } catch (error) {
    await whenFree(() => rm(draft, { force: true }));
    throw error;
  }
}

/** Adds lines to a file that only grows: all of them at once, who reads it meanwhile never has a part of them. */
export async function append(root: string, path: string, ...lines: object[]): Promise<void> {
  await stillAlone();
  await remember(root, path, true);
  const flags = constants.O_RDWR | constants.O_APPEND | constants.O_CREAT;
  await withFile(root, path, { flags, most: longestLines }, async (file, size) => {
    const last = Buffer.alloc(1);
    if (size > 0) await file.read(last, 0, 1, size - 1);
    // A program killed in the middle of a line left it without its end: only that line is lost.
    const start = size > 0 && last.toString() !== '\n' ? '\n' : '';
    await file.appendFile(start + lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
  });
}

/** Adds a text to a file, up to a size: past it, nothing more is written there. */
export async function appendText(root: string, path: string, text: string, most: number): Promise<void> {
  await mkdir(dirname(await inside(root, path)), { recursive: true });
  const flags = constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT;
  await withFile(root, path, { flags, most: Number.POSITIVE_INFINITY }, async (file, size) => {
    if (size + Buffer.byteLength(text) <= most) await file.appendFile(text);
  });
}

/** The lines of a file that only grows. The ones that were cut short are not there. */
export async function readLines(root: string, path: string): Promise<Record<string, unknown>[]> {
  const text = (await read(root, path, longestLines)) ?? '';
  return text.split('\n').flatMap((line) => {
    try {
      const value: unknown = JSON.parse(line);
      return typeof value === 'object' && value !== null ? [value as Record<string, unknown>] : [];
    } catch {
      return [];
    }
  });
}

/** A program at work touches its lock now and then: one this old belongs to nobody. */
const abandoned = 10_000;
const beat = 2_000;
/** Between the lock and the name of its program there is an instant: killed there, it leaves an empty one. */
const nameless = 1_000;
const patience = 15_000;

async function take(lock: string, token: string): Promise<boolean> {
  try {
    await writeFile(lock, token, { flag: 'wx' });
    // Stopped for a while before it wrote its name, it may have lost the lock.
    return (await heldBy(lock))?.token === token;
  } catch (error) {
    // Windows refuses it while the last one is being removed, or is looked at.
    if (codeOf(error) === 'EEXIST' || (process.platform === 'win32' && isHeld(error))) return false;
    throw error;
  }
}

function isRunning(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch (error) {
    return codeOf(error) !== 'ESRCH';
  }
}

interface Held {
  token: string;
  since: number;
}

async function heldBy(lock: string): Promise<Held | undefined> {
  try {
    // Refused for an instant, it is not gone: who has it would wait for itself.
    return await whenFree(async () => {
      const found: Stats = await stat(lock);
      return { token: await readFile(lock, 'utf8'), since: found.mtimeMs };
    });
  } catch {
    return undefined;
  }
}

/** Whether a lock belongs to nobody: its program was killed, or has not touched it for too long. */
function isLeft({ token, since }: Held): boolean {
  const pid = Number.parseInt(token, 10);
  return Date.now() - since > (pid > 0 ? abandoned : nameless) || (pid > 0 && !isRunning(pid));
}

/**
 * Removes a lock. What was done under it is done, whoever looks at it: on Windows, one that stays is taken by the next
 * change once it is old.
 */
async function drop(lock: string): Promise<void> {
  try {
    await whenFree(() => rm(lock, { force: true }));
  } catch (error) {
    if (process.platform !== 'win32' || !isHeld(error)) throw error;
  }
}

/**
 * Where a lock is. Its folder says it: the lock itself comes and goes all the time, and nobody can say where it leads. By a
 * link of this name, nothing would be written: it is made new, or not at all.
 */
const lockIn = async (root: string, path: string): Promise<string> =>
  join(await inside(root, dirname(path)), basename(path));

/** Whether a program at work holds this lock. */
export async function isLocked(root: string, path: string): Promise<boolean> {
  const found = await heldBy(await lockIn(root, path));
  return found !== undefined && !isLeft(found);
}

/** Removes the lock of a program that was killed. */
async function release(lock: string): Promise<void> {
  const found = await heldBy(lock);
  if (!found || !isLeft(found)) return;
  // One at a time: a second one, late, would remove the lock taken since by somebody else.
  const breaking = `${lock}.break`;
  if (!(await take(breaking, `${process.pid} ${randomUUID()}`))) {
    // Killed there too: it happens to the programs that are killed often.
    const other = await heldBy(breaking);
    if (other && isLeft(other)) await drop(breaking);
    return;
  }
  try {
    const now = await heldBy(lock);
    if (now?.token === found.token && now.since === found.since) await drop(lock);
  } finally {
    await drop(breaking);
  }
}

/** The lock the change at work runs under. */
const held = new AsyncLocalStorage<{
  lock: string;
  token: string;
  before?: Before;
  after?: (() => Promise<void>)[];
}>();

/** Stopped for a while, as by a computer that sleeps, a program can have lost its lock: it writes nothing more. */
async function stillAlone(): Promise<void> {
  const mine = held.getStore();
  if (mine && (await heldBy(mine.lock))?.token !== mine.token) {
    throw new EngineError('busy', 'Another program took over while this one was stopped');
  }
}

/** What the files of a change were before it: what they held, or how long they were for the ones that only grow. */
type Before = Record<string, { held: string } | { size: number } | null>;
/** While it is there, a change that goes in several files is not over. Git knows nothing of it. */
const unfinished = '.dummy-proof/undo.tmp';

/** Keeps what a file is before the change at work writes in it for the first time. */
async function remember(root: string, path: string, grows = false): Promise<void> {
  const before = held.getStore()?.before;
  if (!before || Object.hasOwn(before, path)) return;
  const file = await inside(root, path);
  const missing = (error: unknown) => {
    if (codeOf(error) !== 'ENOENT') throw error;
    return null;
  };
  before[path] = grows
    ? await stat(file).then(({ size }) => ({ size }), missing)
    : await whenFree(() => readFile(file, 'base64')).then((held) => ({ held }), missing);
  const kept = await inside(root, unfinished);
  await writeFile(`${kept}.tmp`, JSON.stringify({ of: await folderHere(kept), before }));
  await replace(`${kept}.tmp`, kept);
}

/**
 * The folder where a file is, as this disk alone knows it. A repository can bring this file, with what it wants to have
 * written in the project of somebody: it cannot say this.
 */
async function folderHere(file: string): Promise<string> {
  const { dev, ino, birthtimeNs, ctimeNs } = await stat(dirname(file), { bigint: true });
  // Where the disk does not say when a folder was made, it gives its last change. The number of the disk can be another one
  // once the computer has started again, and that is when a change that was cut short is taken back.
  return [ino, birthtimeNs === ctimeNs ? dev : birthtimeNs].join(' ');
}

/** What a change that was cut short on this computer had written, or nothing. */
async function cutIn(root: string): Promise<Before | undefined> {
  const kept = await inside(root, unfinished);
  const said = await whenFree(() => readFile(kept, 'utf8')).catch(() => undefined);
  if (said === undefined) return undefined;
  try {
    const { of, before } = Object(JSON.parse(said)) as { of?: unknown; before?: unknown };
    return of === (await folderHere(kept)) ? (Object(before) as Before) : undefined;
  } catch {
    // Ours is written whole, or not at all.
    return undefined;
  }
}

/** Puts back what a change that was cut short had written. */
async function undo(root: string): Promise<void> {
  const before = await cutIn(root);
  if (!before) return;
  const kept = await inside(root, unfinished);
  for (const [path, was] of Object.entries(before)) {
    const file = await inside(root, path);
    try {
      if (!was) await whenFree(() => rm(file, { force: true }));
      else if ('size' in was) await whenFree(() => truncate(file, was.size));
      else {
        await writeFile(`${kept}.tmp`, was.held, 'base64');
        await replace(`${kept}.tmp`, file);
      }
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      throw new EngineError('damaged', `A change was cut short, and ${path} cannot be put back: ${why}`);
    }
  }
  await whenFree(() => rm(kept, { force: true }));
}

/**
 * Runs a change that writes in several files, for all of them to be written, or none. What it removes is not put back.
 * Its program can be killed in the middle: the next change of the project starts by undoing it.
 */
export async function wholly<T>(root: string, change: () => Promise<T>): Promise<T> {
  const mine = held.getStore();
  if (!mine) throw new Error('A change of several files runs alone');
  mine.before = {};
  const after: (() => Promise<void>)[] = [];
  mine.after = after;
  try {
    const done = await change();
    await stillAlone();
    const kept = await inside(root, unfinished);
    await whenFree(() => rm(kept, { force: true }));
    delete mine.before;
    for (const act of after) await act();
    return done;
  } catch (error) {
    delete mine.before;
    // Another program that took over has undone it already.
    await stillAlone();
    await undo(root);
    throw error;
  } finally {
    delete mine.before;
    delete mine.after;
  }
}

/** Does something of what the change at work has written once it is there to stay, and never when it is undone. */
export async function afterwards(act: () => Promise<void>): Promise<void> {
  const after = held.getStore()?.after;
  if (after) after.push(act);
  else await act();
}

/** Undoes a change whose program was killed in the middle, for the ones that only read. */
export async function whole(root: string): Promise<void> {
  if (!held.getStore() && (await cutIn(root))) await alone(root, async () => {});
}

/** The lock of a project, for all that changes it. */
const ofProject = '.dummy-proof/lock';

/** Runs one change of the project at a time, whatever the number of programs at work on it. */
export async function alone<T>(
  root: string,
  change: () => Promise<T>,
  { path = ofProject, wait = patience }: { path?: string; wait?: number } = {},
): Promise<T> {
  const lock = await lockIn(root, path);
  const token = `${process.pid} ${randomUUID()}`;
  const start = performance.now();
  const gone = (error: unknown) => {
    if (codeOf(error) !== 'ENOENT') throw error;
    throw new EngineError('no-project', `No project in this folder: ${root}`);
  };
  while (!(await take(lock, token).catch(gone))) {
    await release(lock);
    const waited = performance.now() - start;
    if (waited > wait) {
      throw new EngineError('busy', 'Another program has been writing in this project for too long');
    }
    await pause(1 + Math.random() * 4 + Math.min(200, waited / 50));
  }
  const beating = setInterval(() => {
    const now = new Date();
    utimes(lock, now, now).catch(() => {});
  }, beat).unref();
  try {
    return await held.run({ lock, token }, async () => {
      if (path === ofProject) await undo(root);
      return change();
    });
  } finally {
    clearInterval(beating);
    hasChanged(root);
    if ((await heldBy(lock))?.token === token) await drop(lock);
  }
}
