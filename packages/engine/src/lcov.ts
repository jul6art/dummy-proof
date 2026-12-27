/** What the tests ran of a file: how many of its lines and of its functions there are, and how many ran. */
export interface Measured {
  lines: number;
  ran: number;
  functions: number;
  called: number;
}

/**
 * Whether the tests ran something of it. To load a file runs the lines that name what it holds: when it has functions, one
 * of them ran. A file that has no line to run asks for nothing.
 */
export const isExercised = ({ lines, ran, functions, called }: Measured): boolean =>
  lines === 0 || (ran > 0 && (functions === 0 || called > 0));

/**
 * Reads a report of the lines that ran, in the format of lcov, that the tools of most languages can write. Nothing when it
 * is not one, or when it was cut short. A file can come several times, once for each program that ran it.
 */
export function measuredIn(text: string): Map<string, Measured> | undefined {
  const files = new Map<string, Measured>();
  let at: Measured | undefined;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('SF:')) {
      if (at) return undefined;
      const path = line.slice('SF:'.length).trim().replaceAll('\\', '/');
      at = files.get(path) ?? { lines: 0, ran: 0, functions: 0, called: 0 };
      files.set(path, at);
    } else if (line.trim() === 'end_of_record') {
      if (!at) return undefined;
      at = undefined;
    } else if (line.startsWith('DA:')) {
      if (!at) return undefined;
      at.lines += 1;
      if (Number(line.split(',')[1]) > 0) at.ran += 1;
    } else if (/^FN[LA]?:|^FNDA:/.test(line)) {
      if (!at) return undefined;
      const [name = '', about = ''] = line.split(':', 2);
      // Where it is, then how many times it ran: in two forms, by the age of the tool.
      if (name === 'FN' || name === 'FNL') at.functions += 1;
      else if (Number(about.split(',')[name === 'FNA' ? 1 : 0]) > 0) at.called += 1;
    }
  }
  return at || (files.size === 0 && text.trim()) ? undefined : files;
}
