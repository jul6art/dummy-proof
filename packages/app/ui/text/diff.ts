interface Said {
  kind: 'same' | 'added' | 'removed';
  text: string;
}
/** One line of what a file would become. `skipped` stands for the lines around, that do not change. */
export type Line = Said | { kind: 'skipped'; count: number };

/** What a line begins with, for who does not see its color. */
export const signs = { added: '+', removed: '−', same: ' ', skipped: ' ' } as const;

/** The lines kept around a change, to know where it is. */
const around = 3;
/** Past it, two texts are not compared line by line, but part by part. */
const mostPairs = 4_000_000;

const removed = (lines: string[]): Said[] => lines.map((text) => ({ kind: 'removed', text }));
const added = (lines: string[]): Said[] => lines.map((text) => ({ kind: 'added', text }));

/** The lines that two texts have once each and in the same order, by their places: as many of them as there can be. */
function anchorsOf(before: string[], after: string[]): [number, number][] {
  const placesIn = (lines: string[]) => {
    const places = new Map<string, number>();
    // One that is there twice is no place to know a text by.
    for (const [at, line] of lines.entries()) places.set(line, places.has(line) ? -1 : at);
    return places;
  };
  const there = placesIn(after);
  const pairs = [...placesIn(before)].flatMap(([line, at]): [number, number][] => {
    const to = there.get(line) ?? -1;
    return at < 0 || to < 0 ? [] : [[at, to]];
  });
  // The longest run that goes on in the second text too: the last one of each length, and the one before each.
  const ends: number[] = [];
  const previous: number[] = [];
  for (const [i, [, to]] of pairs.entries()) {
    let [low, high] = [0, ends.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((pairs[ends[middle] ?? 0]?.[1] ?? 0) < to) low = middle + 1;
      else high = middle;
    }
    previous[i] = ends[low - 1] ?? -1;
    ends[low] = i;
  }
  const kept: [number, number][] = [];
  for (let i = ends.at(-1) ?? -1; i >= 0; i = previous[i] ?? -1) kept.push(pairs[i] as [number, number]);
  return kept.reverse();
}

/** Two long texts are cut where a line is in both of them once: each part is then short enough to be compared. */
function compared(before: string[], after: string[]): Said[] {
  if (before.length * after.length <= mostPairs) return pair(before, after);
  const anchors = anchorsOf(before, after);
  if (anchors.length === 0) return [...removed(before), ...added(after)];
  let lines: Said[] = [];
  let [i, j] = [0, 0];
  for (const [at, to] of [...anchors, [before.length, after.length] as const]) {
    lines = lines.concat(compared(before.slice(i, at), after.slice(j, to)));
    const text = before[at];
    if (text !== undefined) lines.push({ kind: 'same', text });
    [i, j] = [at + 1, to + 1];
  }
  return lines;
}

function pair(before: string[], after: string[]): Said[] {
  // The longest run of lines that both have, from each place to the end.
  const width = after.length + 1;
  const common = new Uint32Array((before.length + 1) * width);
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      common[i * width + j] =
        before[i] === after[j]
          ? (common[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(common[(i + 1) * width + j] ?? 0, common[i * width + j + 1] ?? 0);
    }
  }
  const lines: Said[] = [];
  let i = 0;
  let j = 0;
  while (i < before.length && j < after.length) {
    const [old = '', now = ''] = [before[i], after[j]];
    if (old === now) {
      lines.push({ kind: 'same', text: now });
      i++;
      j++;
    } else if ((common[(i + 1) * width + j] ?? 0) >= (common[i * width + j + 1] ?? 0)) {
      lines.push({ kind: 'removed', text: old });
      i++;
    } else {
      lines.push({ kind: 'added', text: now });
      j++;
    }
  }
  return [...lines, ...removed(before.slice(i)), ...added(after.slice(j))];
}

/** Leaves out what is far from any change. */
function near(lines: Said[]): Line[] {
  const isKept = lines.map((_, at) =>
    lines.slice(Math.max(0, at - around), at + around + 1).some(({ kind }) => kind !== 'same'),
  );
  const shown: Line[] = [];
  for (const [at, line] of lines.entries()) {
    const last = shown.at(-1);
    if (isKept[at]) shown.push(line);
    else if (last?.kind === 'skipped') last.count++;
    else shown.push({ kind: 'skipped', count: 1 });
  }
  return shown;
}

/**
 * What a file would become, line by line, against what is there. A last line without its end is another line than the same
 * one with it.
 */
export function linesOfChange(before: string | undefined, after: string): Line[] {
  const lines = after.split('\n');
  if (before === undefined) {
    if (lines.at(-1) === '') lines.pop();
    return lines.map((text) => ({ kind: 'added', text }));
  }
  const old = before.split('\n');
  let start = 0;
  while (start < old.length && start < lines.length && old[start] === lines[start]) start++;
  let end = 0;
  const most = Math.min(old.length, lines.length) - start;
  while (end < most && old[old.length - 1 - end] === lines[lines.length - 1 - end]) end++;
  const same = (texts: string[]): Said[] => texts.map((text) => ({ kind: 'same', text }));
  return near([
    ...same(lines.slice(0, start)),
    ...compared(old.slice(start, old.length - end), lines.slice(start, lines.length - end)),
    ...same(lines.slice(lines.length - end)),
  ]);
}
