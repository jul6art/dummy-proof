/** What the tests ran of a file: how many lines can run, and how many did. */
export interface Measured {
  lines: number;
  ran: number;
}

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
      at = files.get(path) ?? { lines: 0, ran: 0 };
      files.set(path, at);
    } else if (line.trim() === 'end_of_record') {
      if (!at) return undefined;
      at = undefined;
    } else if (line.startsWith('DA:')) {
      if (!at) return undefined;
      at.lines += 1;
      if (Number(line.split(',')[1]) > 0) at.ran += 1;
    }
  }
  return at || (files.size === 0 && text.trim()) ? undefined : files;
}
