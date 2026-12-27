/** The document that the planning writes. */
export const specs = 'docs/specs.md';
/** Who does it already, and what can end it: read before the specs of what is made for others. */
export const market = 'docs/market.md';

/** A title as it is compared: without its number, its marks, and the shape of its quotes. */
export const titleOf = (title: string): string =>
  title
    .replace(/\s#+\s*$/, '')
    .replace(/[*_`]/g, '')
    .replace(/[\u2018\u2019]/g, "'")
    .trim()
    .replace(/^\d+(\.\d+)*[.)]?\s+/, '')
    .toLowerCase();

/** The titles of a document, and whether something is written under each one. A comment is nothing: nobody reads it. */
function sectionsOf(text: string): Map<string, boolean> {
  const found = new Map<string, boolean>();
  let open: { level: number; title: string }[] = [];
  let fence = '';
  for (const line of text.replace(/<!--[\s\S]*?(-->|$)/g, '').split(/\r?\n/)) {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1] ?? '';
    if (fence ? mark.startsWith(fence) : mark) {
      fence = fence ? '' : mark;
      continue;
    }
    const [, signs = '', title = ''] = (!fence && /^ {0,3}(#{1,6})\s+(\S.*)$/.exec(line)) || [];
    if (signs) {
      open = [
        ...open.filter(({ level }) => level < signs.length),
        { level: signs.length, title: titleOf(title) },
      ];
      if (!found.has(titleOf(title))) found.set(titleOf(title), false);
    } else if (/[\p{L}\p{N}]/u.test(line)) {
      for (const { title } of open) found.set(title, true);
    }
  }
  return found;
}

/** The sections that a document does not have, or that are empty. Each is known by its title, in any of its languages. */
export function sectionsMissing(text: string, wanted: Record<string, string>[]): Record<string, string>[] {
  const found = wanted.length > 0 ? sectionsOf(text) : new Map<string, boolean>();
  return wanted.filter((titles) => !Object.values(titles).some((title) => found.get(titleOf(title))));
}

/** An address ends where the text around it goes on. */
const addresses = /https?:\/\/[^\s<>()[\]|,;"'`]+/g;
const days = /(?<!\d)20\d\d-\d\d-\d\d(?!\d)/g;
const isDay = (day: string): boolean => {
  const at = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(day);
};

/**
 * How many sources a document names: a line of a list or of a table with an address, and the day it was read. The same
 * address is one source, and a comment holds none.
 */
export function sourcesIn(text: string): number {
  const found = new Set<string>();
  for (const line of text.replace(/<!--[\s\S]*?(-->|$)/g, '').split(/\r?\n/)) {
    if (!/^\s*([-*+]|\d+[.)]|\|)\s*\S/.test(line)) continue;
    // A day in an address is the one of the page.
    if (!line.replace(addresses, ' ').match(days)?.some(isDay)) continue;
    const other = line.match(addresses)?.find((one) => !found.has(one));
    if (other) found.add(other);
  }
  return found.size;
}

/** A part of a document, from its title to the next one: the titles it is under, and all its lines. */
interface Part {
  titles: string[];
  text: string;
}

/** Every part of a document, under a key that no other part has. What is before the first title has none. */
export function partsOf(text: string): Map<string, Part> {
  const parts = new Map<string, Part>();
  let open: { level: number; title: string }[] = [];
  let fence = '';
  let part: Part = { titles: [], text: '' };
  const keep = () => {
    const name = part.titles.join(' > ');
    let key = name;
    for (let i = 2; parts.has(key); i++) key = `${name} (${i})`;
    parts.set(key, part);
  };
  for (const line of text.split(/\r?\n/)) {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1] ?? '';
    if (fence ? mark.startsWith(fence) : mark) fence = fence ? '' : mark;
    const [, signs = '', title = ''] = (!fence && /^ {0,3}(#{1,6})\s+(\S.*)$/.exec(line)) || [];
    if (signs) {
      keep();
      open = [
        ...open.filter(({ level }) => level < signs.length),
        { level: signs.length, title: titleOf(title) },
      ];
      part = { titles: open.map(({ title }) => title), text: '' };
    }
    part.text += `${line}\n`;
  }
  keep();
  return parts;
}
