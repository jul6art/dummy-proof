import type { IBuffer } from '@xterm/xterm';

/** A place in the history of a terminal, in cells: a wide character takes two. */
export interface Place {
  row: number;
  column: number;
  length: number;
}

/** Every place where the words are, whatever their case. A long line is read over the rows it takes. */
export function find(buffer: IBuffer, words: string): Place[] {
  const wanted = words.toLowerCase();
  if (!wanted) return [];
  const places: Place[] = [];
  for (let first = 0; first < buffer.length; ) {
    let last = first;
    while (buffer.getLine(last + 1)?.isWrapped) last++;
    let text = '';
    for (let row = first; row <= last; row++) text += buffer.getLine(row)?.translateToString() ?? '';
    // Most lines stop here: looking at their cells is far slower.
    if (text.toLowerCase().includes(wanted)) places.push(...placesIn(buffer, first, last, wanted));
    first = last + 1;
  }
  return places;
}

/** A line, over the rows that it takes. Each character knows its cell, counted from the start of the line. */
export interface Line {
  first: number;
  text: string;
  starts: readonly number[];
  width: number;
}

export function lineOf(buffer: IBuffer, first: number, last: number, as = (text: string) => text): Line {
  let text = '';
  const starts: number[] = [];
  let width = 0;
  for (let row = first; row <= last; row++) {
    const line = buffer.getLine(row);
    for (let column = 0; line && column < line.length; column++) {
      const cell = line.getCell(column);
      width = line.length;
      // The second half of a wide character.
      if (!cell?.getWidth()) continue;
      const characters = as(cell.getChars() || ' ');
      for (let i = 0; i < characters.length; i++) starts.push((row - first) * line.length + column);
      text += characters;
    }
  }
  starts.push((last - first + 1) * width);
  return { first, text, starts, width };
}

export function placeIn({ first, starts, width }: Line, at: number, length: number): Place {
  const start = starts[at] ?? 0;
  const end = starts[at + length] ?? start;
  return { row: first + Math.floor(start / width), column: start % width, length: end - start };
}

function placesIn(buffer: IBuffer, first: number, last: number, wanted: string): Place[] {
  const line = lineOf(buffer, first, last, (text) => text.toLowerCase());
  const places: Place[] = [];
  for (let at = line.text.indexOf(wanted); at >= 0; at = line.text.indexOf(wanted, at + wanted.length))
    places.push(placeIn(line, at, wanted.length));
  return places;
}
