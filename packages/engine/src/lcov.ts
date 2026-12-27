/** What the tests ran of a file: how many of its lines and of its functions there are, and how many ran. */
export interface Measured {
  lines: number;
  ran: number;
  functions: number;
  called: number;
}

/**
 * Whether the tests ran something of it. To load a file runs the lines that name what it holds: when it has functions, one
 * of them ran. A file that has nothing to run asks for nothing.
 */
export const isExercised = ({ lines, ran, functions, called }: Measured): boolean =>
  functions > 0 ? called > 0 : lines === 0 || ran > 0;

const nothing = (): Measured => ({ lines: 0, ran: 0, functions: 0, called: 0 });
/** What a record says in one number, for the tools that write no more than that. */
const totals: Record<string, keyof Measured> = { LF: 'lines', LH: 'ran', FNF: 'functions', FNH: 'called' };

/**
 * Reads a report of the lines that ran, in the format of lcov, that the tools of most languages can write. Nothing when it
 * is not one, or when it was cut short. A file can come several times, once for each program that ran it.
 */
export function measuredIn(text: string): Map<string, Measured> | undefined {
  const files = new Map<string, Measured>();
  let at: { path: string; seen: Measured; said: Measured } | undefined;
  for (const line of text.split(/\r?\n/)) {
    const [, name = '', about = ''] = /^([A-Z]+):(.*)$/.exec(line) ?? [];
    if (name === 'SF') {
      if (at) return undefined;
      at = { path: about.trim().replaceAll('\\', '/'), seen: nothing(), said: nothing() };
    } else if (line.trim() === 'end_of_record') {
      if (!at) return undefined;
      const { path, seen, said } = at;
      const known = files.get(path) ?? nothing();
      const byLine = seen.lines > 0 ? seen : said;
      // Some name the functions, and say how many ran in one number only.
      const isCounted = seen.functions > 0 && (seen.called > 0 || said.called === 0);
      const byFunction = isCounted ? seen : said;
      files.set(path, {
        lines: known.lines + byLine.lines,
        ran: known.ran + byLine.ran,
        functions: known.functions + Math.max(byFunction.functions, seen.functions),
        called: known.called + byFunction.called,
      });
      at = undefined;
    } else if (/^(DA|FN|FNL|FNDA|FNA|LF|LH|FNF|FNH)$/.test(name)) {
      if (!at) return undefined;
      const { seen, said } = at;
      const total = totals[name];
      const hasRun = (i: number) => Number(about.split(',')[i]) > 0;
      if (total) said[total] = Number(about) || 0;
      else if (name === 'DA') {
        seen.lines += 1;
        if (hasRun(1)) seen.ran += 1;
      }
      // Where a function is, then how many times it ran: in two forms, by the age of the tool.
      else if (name === 'FN' || name === 'FNL') seen.functions += 1;
      else if (hasRun(name === 'FNA' ? 1 : 0)) seen.called += 1;
    }
  }
  return at || (files.size === 0 && text.trim()) ? undefined : files;
}
