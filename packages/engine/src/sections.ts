/** A title as it is compared: without its number, its marks, and the shape of its quotes. */
const plain = (title: string): string =>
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
        { level: signs.length, title: plain(title) },
      ];
      if (!found.has(plain(title))) found.set(plain(title), false);
    } else if (/[\p{L}\p{N}]/u.test(line)) {
      for (const { title } of open) found.set(title, true);
    }
  }
  return found;
}

/** The sections that a document does not have, or that are empty. Each is known by its title, in any of its languages. */
export function sectionsMissing(text: string, wanted: Record<string, string>[]): Record<string, string>[] {
  const found = wanted.length > 0 ? sectionsOf(text) : new Map<string, boolean>();
  return wanted.filter((titles) => !Object.values(titles).some((title) => found.get(plain(title))));
}
