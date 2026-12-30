/** A program and its arguments. */
export const isCommand = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((one) => typeof one === 'string') &&
  value[0] !== '';

/** A file of the project, by its path from there. */
const isPath = (value: unknown): value is string =>
  typeof value === 'string' && !/^([/\\]|[a-z]:)|(^|[/\\])\.\.([/\\]|$)/i.test(value);

/** The engine removes this file: nothing else it could name ends so. */
export const isReport = (value: unknown): value is string => isPath(value) && /[^/\\]\.xml$/i.test(value);

/** The same, for the lines that the tests ran. */
export const isReportOfLines = (value: unknown): value is string =>
  isPath(value) && /[^/\\]\.info$/i.test(value);

/** The same, for a number that a tool measured. */
export const isReportOfNumbers = (value: unknown): value is string =>
  isPath(value) && /[^/\\]\.report\.json$/i.test(value);

/** What runs in a page, and that a page can read as it is. */
export const isPageTool = (value: unknown): value is string => isPath(value) && /[^/\\]\.js$/.test(value);

/**
 * What a program is started with, from the words of a person. No shell reads them: what only a shell understands is
 * refused, and not passed along to the program. So is what nobody sees: they agree to what they read.
 */
export function commandFrom(words: string): string[] | undefined {
  if (/[|&;<>`$\p{Cc}\p{Cf}]/u.test(words) || /^\s*\w+=/.test(words)) return undefined;
  // Windows writes its paths with it. Anywhere else, only a shell knows what it is for.
  if (words.includes('\\') && process.platform !== 'win32') return undefined;
  const parts: string[] = [];
  let quote = '';
  let isInPart = false;
  for (const one of words) {
    const isQuote = quote ? one === quote : one === '"' || one === "'";
    if (!quote && /\s/.test(one)) {
      isInPart = false;
      continue;
    }
    if (!isInPart) parts.push('');
    isInPart = true;
    if (isQuote) quote = quote ? '' : one;
    else parts.push(`${parts.pop()}${one}`);
  }
  return quote || !isCommand(parts) ? undefined : parts;
}

/** The name of a commit, whole. */
export const isCommit = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{40,64}$/.test(value);
