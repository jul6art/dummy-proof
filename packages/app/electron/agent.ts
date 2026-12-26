import { type SpawnOptions, spawn } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { userInfo } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';
import type { Agent } from './api.ts';

const longest = 1024 * 1024;

/** Runs a program with no input. Nothing comes back when it fails, says too much or takes too long. */
function outputOf(file: string, args: string[], options: SpawnOptions): Promise<string | undefined> {
  return new Promise((done) => {
    try {
      const child = spawn(file, args, {
        ...options,
        stdio: ['ignore', 'pipe', 'ignore'],
        killSignal: 'SIGKILL',
        windowsHide: true,
      });
      let printed = '';
      const finish = (code: number | null) => {
        child.stdout?.destroy();
        done(code === 0 ? printed : undefined);
      };
      child.stdout?.setEncoding('utf8').on('data', (text: string) => {
        printed += text;
        if (printed.length > longest) child.kill('SIGKILL');
      });
      child.on('error', () => done(undefined));
      child.on('close', finish);
      // A program it leaves behind keeps the output open, sometimes for ever. What the first one wrote is
      // already there: one more turn of the event loop reads it.
      child.on('exit', (code) => setTimeout(() => setImmediate(finish, code), 100));
    } catch {
      done(undefined);
    }
  });
}

function inherited(env: NodeJS.ProcessEnv): string {
  return Object.entries(env).find(([name]) => name.toUpperCase() === 'PATH')?.[1] ?? '';
}

/**
 * The path of the person's own terminal. An app started from the desktop does not have it: on macOS and Linux,
 * it is asked to their login shell. Interactive, because most installers write in the start file of that one.
 */
export async function loginPath(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  timeout = 5_000,
): Promise<string> {
  if (platform === 'win32' || !env.SHELL) return inherited(env);
  // Detached: an interactive shell would take over the terminal the app was started from.
  const printed = await outputOf(env.SHELL, ['-ilc', '/usr/bin/env'], { env, timeout, detached: true });
  // The last one: the start files of the shell can print anything before.
  return (
    printed
      ?.match(/^PATH=.+$/gm)
      ?.at(-1)
      ?.slice('PATH='.length) ?? inherited(env)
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

export function findAgent(path: string, platform: NodeJS.Platform): string | undefined {
  const names = platform === 'win32' ? ['claude.exe', 'claude.cmd'] : ['claude'];
  return path
    .split(delimiter)
    .filter(isAbsolute)
    .flatMap((folder) => names.map((name) => join(folder, name)))
    .find((file) => runs(file, platform));
}

export async function versionOf(file: string, path: string, timeout = 10_000): Promise<string | undefined> {
  const printed = await outputOf(file, ['--version'], { env: { ...process.env, PATH: path }, timeout });
  // As its documentation writes it. Anything else it prints can hold another number.
  return printed?.match(/^(\d+\.\d+\.\d+\S*) \(Claude Code\)$/m)?.[1];
}

/** The environment of the person, with the shell of their account when nothing names it. */
function own(): NodeJS.ProcessEnv {
  if (process.env.SHELL) return process.env;
  try {
    return { ...process.env, SHELL: userInfo().shell ?? undefined };
  } catch {
    return process.env;
  }
}

/** Looks for the agent the person installed. Its sign-in and its files are none of the app's business. */
export async function detectAgent(): Promise<Agent> {
  const path = await loginPath(own(), process.platform);
  const file = findAgent(path, process.platform);
  if (!file) return { found: false };
  const version = await versionOf(file, path);
  return version ? { found: true, version } : { found: true };
}
