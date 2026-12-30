import { spawn } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { userInfo } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';
import { around, startOf, stop } from '@dummy-proof/engine';
import { type Adapter, claudeCode } from './adapters.ts';
import type { Found } from './api.ts';

const longest = 1024 * 1024;

/**
 * Runs a program with no input. Nothing comes back when it fails, says too much or takes too long: it is stopped then, with
 * what it started.
 */
function outputOf(
  program: string,
  words: string[],
  { env, timeout }: { env: NodeJS.ProcessEnv; timeout: number },
): Promise<string | undefined> {
  return new Promise((done) => {
    try {
      const start = startOf([program, ...words], { env });
      if (!start) return done(undefined);
      const { file, args, ...how } = start;
      const child = spawn(file, args, {
        ...how,
        env,
        stdio: ['ignore', 'pipe', 'ignore'],
        // At the head of a group. An interactive shell would take over the terminal the app was started from, otherwise.
        detached: process.platform !== 'win32',
        windowsHide: true,
      });
      const late = setTimeout(() => stop(child), timeout);
      let printed = '';
      const finish = (code: number | null) => {
        clearTimeout(late);
        child.stdout?.destroy();
        done(code === 0 ? printed : undefined);
      };
      child.stdout?.setEncoding('utf8').on('data', (text: string) => {
        printed += text;
        if (printed.length > longest) stop(child);
      });
      child.on('error', () => {
        clearTimeout(late);
        done(undefined);
      });
      child.on('close', finish);
      // A program it leaves behind keeps the output open, sometimes for ever. What the first one wrote is
      // already there: one more turn of the event loop reads it.
      child.on('exit', (code) => setTimeout(() => setImmediate(finish, code), 100));
    } catch {
      done(undefined);
    }
  });
}

function pathOf(env: NodeJS.ProcessEnv): string {
  // Windows calls it "Path".
  return Object.entries(env).find(([name]) => name.toUpperCase() === 'PATH')?.[1] ?? '';
}

// A mark first: the start files of the shell can print anything before the answer. Every shell reads these words
// the same way.
const question = "/usr/bin/printf '\\0'; /usr/bin/env -0";

/**
 * The environment of the person's own terminal. An app started from the desktop does not have it: on macOS and
 * Linux, it is asked to their login shell. Interactive, because most installers write in the start file of that one.
 */
export async function loginEnvironment(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  timeout = 5_000,
): Promise<NodeJS.ProcessEnv> {
  if (platform === 'win32' || !env.SHELL) return env;
  const printed = await outputOf(env.SHELL, ['-ilc', question], { env, timeout });
  const entries = printed?.split('\0').slice(1, -1) ?? [];
  if (entries.length === 0) return env;
  return Object.fromEntries(
    entries.map((entry) => {
      const end = entry.indexOf('=');
      return [entry.slice(0, end), entry.slice(end + 1)];
    }),
  );
}

function runs(file: string, platform: NodeJS.Platform): boolean {
  try {
    // Windows decides by the extension.
    if (platform !== 'win32') accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

export function findAgent(
  path: string,
  platform: NodeJS.Platform,
  { programs }: Pick<Adapter, 'programs'> = claudeCode,
): string | undefined {
  const names = platform === 'win32' ? programs.win32 : programs.other;
  return path
    .split(delimiter)
    .filter(isAbsolute)
    .flatMap((folder) => names.map((name) => join(folder, name)))
    .find((file) => runs(file, platform));
}

export async function versionOf(
  file: string,
  env: NodeJS.ProcessEnv,
  timeout = 10_000,
  { version }: Pick<Adapter, 'version'> = claudeCode,
): Promise<string | undefined> {
  const printed = await outputOf(file, ['--version'], { env: { ...env, ...around }, timeout });
  return printed?.match(version)?.[1];
}

/** Its own environment, with the shell of the account when nothing names it. */
function own(): NodeJS.ProcessEnv {
  if (process.env.SHELL) return process.env;
  try {
    return { ...process.env, SHELL: userInfo().shell ?? undefined };
  } catch {
    return process.env;
  }
}

/** The agent the person installed, and the environment it would have in their terminal. */
export interface Installed {
  file: string;
  env: NodeJS.ProcessEnv;
  adapter: Adapter;
}

let asked: Promise<NodeJS.ProcessEnv> | undefined;
/**
 * What the programs of the person find when they start them by themselves. Their shell can take a second to open: who asks
 * while it does has the same answer. After, it is asked again.
 */
export function environmentHere(): Promise<NodeJS.ProcessEnv> {
  asked ??= loginEnvironment(own(), process.platform).finally(() => {
    asked = undefined;
  });
  return asked;
}

/** Looks for the agent. Its sign-in and its files are none of the app's business. */
export async function locateAgent(adapter: Adapter = claudeCode): Promise<Installed | undefined> {
  const env = await environmentHere();
  const file = findAgent(pathOf(env), process.platform, adapter);
  return file ? { file, env, adapter } : undefined;
}

/** Which of two versions comes first, by their three numbers. */
function order(one: string, other: string): number {
  const numbers = (version: string) => version.split(/[.\-+]/, 3).map(Number);
  const [mine, theirs] = [numbers(one), numbers(other)];
  return mine.map((number, i) => number - (theirs[i] ?? 0)).find((gap) => gap !== 0) ?? 0;
}

export async function describeAgent(installed: Installed | undefined): Promise<Found> {
  if (!installed) return { found: false };
  const { file, env, adapter } = installed;
  const version = await versionOf(file, env, undefined, adapter);
  if (!version) return { found: true };
  const { tried } = adapter;
  const isTried = !tried || (order(version, tried.from) >= 0 && order(version, tried.before) < 0);
  return { found: true, version, ...(isTried ? {} : { tried }) };
}
