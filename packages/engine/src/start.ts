import { statSync } from 'node:fs';
import { delimiter, extname, isAbsolute, join, resolve } from 'node:path';

/** A program as the system starts it. */
export interface Start {
  file: string;
  args: string[];
  /** On Windows, the arguments are the line as it is: they have been written for who reads them. */
  windowsVerbatimArguments?: true;
}

/** What a variable holds. Windows does not tell the case of their names. */
const variableOf = (env: NodeJS.ProcessEnv, name: string): string | undefined =>
  Object.entries(env).find(([one]) => one.toUpperCase() === name)?.[1];

const isFile = (path: string): boolean => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

/** A program of the system itself, by its place: a file of that name in a project is not it. */
export const ofWindows = (name: string, env: NodeJS.ProcessEnv = process.env): string =>
  join(variableOf(env, 'SYSTEMROOT') || 'C:\\Windows', 'System32', name);

/**
 * What a program is given around it, for the ones that it starts by their name. Windows looks in the current folder first,
 * and a program of npm is a script that starts "node": it would be the one that came with a project.
 */
export const around: NodeJS.ProcessEnv =
  process.platform === 'win32' ? { NoDefaultCurrentDirectoryInExePath: '1' } : {};

/** What Windows starts by itself, then the scripts that only its shell reads: the programs of npm are among these. */
const ends = ['.exe', '.com', '.cmd', '.bat'];

/** The file of a program. One without a folder is one of the path, never one of the project. */
function found(name: string, env: NodeJS.ProcessEnv, root: string): string | undefined {
  const folders = /[\\/]/.test(name)
    ? [root]
    : (variableOf(env, 'PATH') ?? '')
        .split(delimiter)
        .map((folder) => folder.replaceAll('"', ''))
        .filter(isAbsolute);
  const hasEnd = ends.includes(extname(name).toLowerCase());
  return folders
    .flatMap((folder) => (hasEnd ? [name] : ends.map((end) => name + end)).map((one) => resolve(folder, one)))
    .find(isFile);
}

/** Every sign that the shell of Windows reads as its own. */
const signs = /[()\][%!^"`<>&|;, =*?]/g;

/** One word for that shell to give as it is. Twice: a script of npm hands its arguments to another line, read again. */
function wordFor(text: string): string {
  const quoted = `"${text.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;
  return quoted.replace(signs, '^$&').replace(signs, '^$&');
}

/**
 * How a program is started, with its arguments as they are written. Nothing to do but on Windows, which looks for a program
 * in the current folder first, and starts no script by itself. Nothing comes back when there is no such program there.
 */
export function startOf(
  [file = '', ...args]: string[],
  {
    env,
    root = '.',
    platform = process.platform,
  }: { env: NodeJS.ProcessEnv; root?: string; platform?: string },
): Start | undefined {
  if (platform !== 'win32') return { file, args };
  const path = found(file, env, root);
  if (!path) return undefined;
  if (!/\.(cmd|bat)$/i.test(path)) return { file: path, args };
  // A line ends there, whatever is around: the rest would be another command.
  if ([path, ...args].some((word) => /[\r\n\0]/.test(word))) return undefined;
  const line = [path.replace(signs, '^$&'), ...args.map(wordFor)].join(' ');
  return {
    file: ofWindows('cmd.exe', env),
    args: ['/d', '/s', '/c', `"${line}"`],
    windowsVerbatimArguments: true,
  };
}
