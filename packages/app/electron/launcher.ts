// How an agent is told to start a program of the plugin, when it asks for a line that a shell reads.
import { posix, win32 } from 'node:path';

/** The programs of the plugin that are named to an agent, by their file in "dist". */
export type Program = 'hook' | 'status';

/** One word of a line for the shell of the other systems. */
const quoted = (text: string): string => `'${text.replaceAll("'", "'\\''")}'`;

/** Every sign that PowerShell takes for a single quote. */
const singles = /(['‘’‚‛]+)/;

/**
 * One path in a line that Git Bash and PowerShell both read as it is: Claude Code runs its status line with the first one
 * when it is there, and with the other one when it is not. It begins with its drive, out of any quote: PowerShell ends a
 * word where a quote that began it ends.
 */
const forBoth = (path: string): string =>
  path
    .replaceAll('\\', '/')
    .split(/([^\w/:.-]+)/)
    .map((part, i) => {
      if (i % 2 === 0) return part;
      return part
        .split(singles)
        .map((one, j) => (one ? (j % 2 === 0 ? `'${one}'` : `"${one}"`) : ''))
        .join('');
    })
    .join('');

/** Its own shell is named in none of its settings: Codex hands the line to the one of the system. */
export type Reader = 'claude-code' | 'codex';

export function startLineOf(
  program: Program,
  plugin: string,
  reader: Reader,
  platform: NodeJS.Platform = process.platform,
): string {
  if (platform !== 'win32') {
    const files = ['launcher/run', `dist/${program}.mjs`];
    return files.map((file) => quoted(posix.join(plugin, file))).join(' ');
  }
  const launcher = win32.join(plugin, 'launcher', 'on windows.cmd');
  // After a dot, the first one reads this file itself: by its name alone, it loses the path that has an "&". The other one
  // starts it.
  return `${reader === 'codex' ? `"${launcher}"` : `. ${forBoth(launcher)}`} ${program}`;
}
