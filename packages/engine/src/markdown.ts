/** Every sign that a terminal would obey, drawn: what a program printed is read here, and does nothing. */
export const drawn = (text: string): string =>
  text
    .replace(/\r\n/g, '\n')
    // biome-ignore lint/suspicious/noControlCharactersInRegex: they are what is looked for.
    .replace(/[\0-\x08\x0b-\x1f]/g, (char) => String.fromCodePoint(0x2400 + char.charCodeAt(0)))
    .replace(/[\x7f-\x9f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '\ufffd');

/** A run of text in a line. Nothing here is a tag, an image or an address to follow: what a document holds is read. */
export type Inline =
  | { kind: 'text' | 'code'; text: string }
  | { kind: 'strong' | 'em' | 'strike'; inlines: Inline[] }
  | { kind: 'link'; inlines: Inline[]; address: string };

export type Block =
  | { kind: 'title'; level: number; inlines: Inline[] }
  | { kind: 'text'; inlines: Inline[] }
  | { kind: 'code'; text: string; about: string }
  | { kind: 'quote'; blocks: Block[] }
  | { kind: 'list'; start: number | undefined; items: Block[][] }
  | { kind: 'table'; head: Inline[][]; rows: Inline[][][] }
  | { kind: 'rule' };

/** Deeper, it is shown as it is written. */
const deepest = 8;
/** One paragraph longer than that is shown as it is written. */
const longest = 20_000;

const escaping = /\\([!-/:-@[-`{-~])/y;
const code = /(`+)(?!`)([\s\S]*?[^`])\1(?!`)/y;
const link = /!?\[([^[\]]*)\]\(([^()\n]*(?:\([^()\n]*\)[^()\n]*)*)\)/y;
const marks = [
  ['strong', '**'],
  ['strong', '__'],
  ['strike', '~~'],
  ['em', '*'],
  ['em', '_'],
] as const;

const at = (pattern: RegExp, text: string, from: number): RegExpExecArray | null => {
  pattern.lastIndex = from;
  return pattern.exec(text);
};
const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);
const isSpace = (char: string | undefined) => char === undefined || /\s/.test(char);

/** Where a mark that opens is closed: after something, and for `_`, not in the middle of a word. */
function closing(text: string, mark: string, from: number): number {
  for (let i = text.indexOf(mark, from + 1); i >= 0; i = text.indexOf(mark, i + mark.length)) {
    const isInWord = mark.startsWith('_') && isWord(text[i + mark.length]);
    if (!isSpace(text[i - 1]) && !isInWord) return i;
  }
  return -1;
}

export function inlinesOf(text: string, depth = 0): Inline[] {
  if (depth > deepest || text.length > longest) return [{ kind: 'text', text }];
  const found: Inline[] = [];
  /** Looked for once and not closed, a mark is not closed further on either. */
  const lost = new Set<string>();
  let plain = '';
  const push = (one: Inline) => {
    if (plain) found.push({ kind: 'text', text: plain });
    plain = '';
    found.push(one);
  };
  let i = 0;
  while (i < text.length) {
    const char = text[i] ?? '';
    const escaped = char === '\\' && at(escaping, text, i);
    if (escaped) {
      plain += escaped[1];
      i += 2;
      continue;
    }
    if (char === '`') {
      const span = at(code, text, i);
      const signs = /^`+/.exec(text.slice(i, i + longest))?.[0] ?? char;
      if (span) push({ kind: 'code', text: span[2] ?? '' });
      else plain += signs;
      i += span ? span[0].length : signs.length;
      continue;
    }
    const linked = (char === '[' || char === '!') && at(link, text, i);
    if (linked) {
      push({ kind: 'link', inlines: inlinesOf(linked[1] ?? '', depth + 1), address: linked[2] ?? '' });
      i += linked[0].length;
      continue;
    }
    const [kind, mark] = marks.find(([, one]) => !lost.has(one) && text.startsWith(one, i)) ?? [];
    const canOpen = mark && !isSpace(text[i + mark.length]) && !(mark.startsWith('_') && isWord(text[i - 1]));
    if (kind && mark && canOpen) {
      const end = closing(text, mark, i + mark.length);
      if (end > 0) {
        push({ kind, inlines: inlinesOf(text.slice(i + mark.length, end), depth + 1) });
        i = end + mark.length;
        continue;
      }
      lost.add(mark);
    }
    plain += char;
    i++;
  }
  if (plain) found.push({ kind: 'text', text: plain });
  return found;
}

const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const title = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/;
const rule = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const quote = /^ {0,3}> ?/;
const item = /^( *)([-*+]|\d{1,9}[.)])(\s+|$)/;
const under = /^ {0,3}(=+|-+)\s*$/;
const isBlank = (line: string | undefined) => !line?.trim();
const starts = (line: string) =>
  fence.test(line) || title.test(line) || rule.test(line) || quote.test(line) || item.test(line);

/** The cells of a line of a table. A `\|` is a part of one. */
const cellsOf = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||(?<!\\)\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll('\\|', '|'));
const isLineOfTable = (line: string | undefined): boolean =>
  line?.includes('-') === true && line.includes('|') && cellsOf(line).every((cell) => /^:?-+:?$/.test(cell));

function blocksIn(lines: string[], depth: number): Block[] {
  if (depth > deepest) return [{ kind: 'code', text: lines.join('\n'), about: '' }];
  const blocks: Block[] = [];
  let i = 0;
  const line = () => lines[i] ?? '';
  while (i < lines.length) {
    if (isBlank(line())) {
      i++;
      continue;
    }
    const open = fence.exec(line());
    if (open) {
      const sign = open[1] ?? '';
      const end = lines.findIndex(
        (one, at) => at > i && one.trim().startsWith(sign) && !one.trim().replaceAll(sign[0] ?? '', ''),
      );
      const last = end < 0 ? lines.length : end;
      blocks.push({ kind: 'code', text: lines.slice(i + 1, last).join('\n'), about: (open[2] ?? '').trim() });
      i = last + 1;
      continue;
    }
    const heading = title.exec(line());
    if (heading) {
      blocks.push({ kind: 'title', level: heading[1]?.length ?? 1, inlines: inlinesOf(heading[2] ?? '') });
      i++;
      continue;
    }
    if (rule.test(line())) {
      blocks.push({ kind: 'rule' });
      i++;
      continue;
    }
    if (quote.test(line())) {
      const inside: string[] = [];
      for (; quote.test(line()); i++) inside.push(line().replace(quote, ''));
      blocks.push({ kind: 'quote', blocks: blocksIn(inside, depth + 1) });
      continue;
    }
    const first = item.exec(line());
    if (first) {
      const isNumbered = /\d/.test(first[2] ?? '');
      const items: Block[][] = [];
      for (
        let one = item.exec(line());
        one && /\d/.test(one[2] ?? '') === isNumbered;
        one = item.exec(line())
      ) {
        // A line further to the left is of the list above.
        if (items.length > 0 && (one[1]?.length ?? 0) < (first[1]?.length ?? 0)) break;
        const width = (one[1]?.length ?? 0) + (one[2]?.length ?? 0) + 1;
        const inside = [line().slice(Math.min(one[0].length, width + 3))];
        i++;
        while (i < lines.length) {
          const isDeeper = line().length - line().trimStart().length >= width;
          const isNext = !isDeeper && (starts(line()) || isBlank(lines[i - 1]));
          if (isBlank(line()) ? isBlank(lines[i + 1]) : isNext) break;
          inside.push(isDeeper ? line().slice(width) : line());
          i++;
        }
        items.push(blocksIn(inside, depth + 1));
        while (i < lines.length && isBlank(line())) i++;
      }
      blocks.push({
        kind: 'list',
        start: isNumbered ? Number.parseInt(first[2] ?? '1', 10) : undefined,
        items,
      });
      continue;
    }
    if (line().includes('|') && isLineOfTable(lines[i + 1])) {
      const cells = () => cellsOf(line()).map((cell) => inlinesOf(cell));
      const head = cells();
      i += 2;
      const rows: Inline[][][] = [];
      for (; !isBlank(line()) && line().includes('|'); i++) rows.push(cells());
      blocks.push({ kind: 'table', head, rows });
      continue;
    }
    if (/^( {4}|\t)/.test(line())) {
      const inside: string[] = [];
      for (; /^( {4}|\t)/.test(line()); i++) inside.push(line().replace(/^( {4}|\t)/, ''));
      blocks.push({ kind: 'code', text: inside.join('\n'), about: '' });
      continue;
    }
    const words = [line()];
    i++;
    while (i < lines.length && !isBlank(line()) && !under.test(line()) && !starts(line())) {
      words.push(line());
      i++;
    }
    const inlines = inlinesOf(
      words
        .map((one) => one.trimStart())
        .join('\n')
        .trimEnd(),
    );
    if (under.test(line()) && i < lines.length) {
      blocks.push({ kind: 'title', level: line().includes('=') ? 1 : 2, inlines });
      i++;
    } else {
      blocks.push({ kind: 'text', inlines });
    }
  }
  return blocks;
}

/**
 * What a document in Markdown says, for the person to read it. All that is in the file is there: a tag, a comment, or the
 * address of a link is shown as a text, and nothing is left out.
 */
export const blocksOf = (text: string): Block[] => blocksIn(drawn(text).split('\n'), 0);
