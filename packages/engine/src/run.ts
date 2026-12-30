import { type ChildProcess, execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, openSync, writeSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { constants } from 'node:os';
import { dirname } from 'node:path';
import { inside } from './files.ts';
import { around, ofWindows, startOf } from './start.ts';

export interface Run {
  /** Missing when the program did not start, or was stopped. */
  exitCode?: number;
  stopped?: 'too-long' | 'too-much' | 'cancelled';
  seconds: number;
  /** The mark of all that it printed. */
  output: string;
  /** All that it printed, when nothing of it was to be kept. */
  printed?: string;
}

/** Enough for the longest suites. Past it, a program prints in a loop and would fill the disk. */
const most = 64 * 1024 * 1024;
/** And enough to say one count. */
const mostUnkept = 1024 * 1024;

/** At work now. The program that asked for them can leave before they do. */
const running = new Set<ChildProcess>();
process.on('exit', () => running.forEach(stop));

/** Stops a program and the ones it started. Elsewhere than on Windows, it was started `detached`: at the head of a group. */
export function stop(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    // Once it is over, Windows gives its number to any other program, and that one would be stopped.
    if (child.exitCode !== null || child.signalCode !== null) return;
    execFile(ofWindows('taskkill.exe'), ['/pid', String(child.pid), '/T', '/F'], () => {});
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    // They have all left.
  }
}

/** Longer than it takes to read what a program printed before it left. */
const last = 1_000;

/**
 * Runs a program in the project: a file and its arguments, never a line for a shell to read. Without a place for what it
 * prints, nothing of it is written anywhere.
 */
export async function run(
  root: string,
  command: string[],
  options: {
    env: NodeJS.ProcessEnv;
    minutes: number;
    output?: string | undefined;
    signal?: AbortSignal;
    /** What it says aside, its warnings and its errors, is not what it was asked. */
    isQuiet?: true;
  },
): Promise<Run> {
  const path = options.output === undefined ? undefined : await inside(root, options.output);
  if (path) await mkdir(dirname(path), { recursive: true });
  const output = path ? openSync(path, 'w') : undefined;
  const unkept: Buffer[] = [];
  const hash = createHash('sha256');
  const start = performance.now();
  let stopped: Run['stopped'];
  let left = output === undefined ? mostUnkept : most;
  try {
    const begun = startOf(command, { env: options.env, root });
    const exitCode = await new Promise<number | undefined>((done, fail) => {
      if (!begun) return done(undefined);
      const { file, args, ...how } = begun;
      const child = spawn(file, args, {
        ...how,
        cwd: root,
        env: { ...options.env, ...around },
        // Through the engine: a program that got away would write in the file for as long as it wants.
        stdio: ['ignore', 'pipe', 'pipe'],
        // At the head of a group, which can be stopped whole.
        detached: process.platform !== 'win32',
        windowsHide: true,
        shell: false,
      });
      running.add(child);
      const end = (why: NonNullable<Run['stopped']>) => {
        stopped ??= why;
        stop(child);
      };
      const cancel = () => end('cancelled');
      options.signal?.addEventListener('abort', cancel);
      if (options.signal?.aborted) cancel();
      const limit = setTimeout(() => end('too-long'), options.minutes * 60_000);
      const sides = [child.stdout, child.stderr].map((stream) => ({ stream, line: [] as Buffer[] }));
      const finish = (settle: () => void) => {
        clearTimeout(limit);
        options.signal?.removeEventListener('abort', cancel);
        running.delete(child);
        for (const { stream } of sides) stream.destroy();
        settle();
      };
      const write = (...parts: Buffer[]) => {
        try {
          for (const part of parts) {
            if (output === undefined) unkept.push(part);
            else for (let at = 0; at < part.length; ) at += writeSync(output, part, at);
            hash.update(part);
          }
        } catch (error) {
          stop(child);
          finish(() => fail(error));
        }
      };
      // Each side has its own pipe: a line is written whole, or it could fall in the middle of one of the other side.
      for (const side of sides) {
        side.stream.on('data', (chunk: Buffer) => {
          if (options.isQuiet && side.stream === child.stderr) return;
          const kept = chunk.subarray(0, left);
          left -= kept.length;
          const whole = kept.lastIndexOf('\n') + 1;
          if (whole > 0) write(...side.line.splice(0), kept.subarray(0, whole));
          side.line.push(kept.subarray(whole));
          if (kept.length < chunk.length) end('too-much');
        });
      }
      child.on('error', () => finish(() => done(undefined)));
      child.on('exit', (code, signal) => {
        // What it left running would go on in the back of the person.
        stop(child);
        // As a shell says it: 128, and the number of the signal that ended it.
        const said = code ?? 128 + (signal ? constants.signals[signal] : 0);
        const settle = () => {
          // The last lines, when they have no end.
          const [one = Buffer.alloc(0), other = Buffer.alloc(0)] = sides.map(({ line }) =>
            Buffer.concat(line.splice(0)),
          );
          write(one, Buffer.from(one.length > 0 && other.length > 0 ? '\n' : ''), other);
          finish(() => done(stopped ? undefined : said));
        };
        child.on('close', settle);
        // One that left the group holds the other end: nobody waits for it, and it has nobody to write to any more.
        setTimeout(() => setImmediate(settle), last).unref();
      });
    });
    return {
      ...(exitCode === undefined ? {} : { exitCode }),
      ...(stopped ? { stopped } : {}),
      seconds: Math.round((performance.now() - start) / 100) / 10,
      output: hash.digest('hex'),
      ...(output === undefined ? { printed: Buffer.concat(unkept).toString('utf8') } : {}),
    };
  } finally {
    if (output !== undefined) closeSync(output);
  }
}
