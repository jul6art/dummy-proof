import type { IBuffer, ILink } from '@xterm/xterm';
import { lineOf, placeIn } from './find';

/** What ends a sentence, and not an address. */
const after = /[.,;:!?'*)\]}]+$/;

/** The addresses of pages that are written on a row of a terminal, counted from 0. A long one goes on over the next rows. */
export function addressesOn(buffer: IBuffer, row: number): Pick<ILink, 'range' | 'text'>[] {
  let [first, last] = [row, row];
  while (first > 0 && buffer.getLine(first)?.isWrapped) first--;
  while (buffer.getLine(last + 1)?.isWrapped) last++;
  const line = lineOf(buffer, first, last);
  // The lines of a frame are next to what they hold.
  return [...line.text.matchAll(/https?:\/\/[^\s"<>`\u2500-\u257f]+/gi)].map((found) => {
    const text = found[0].replace(after, '');
    const { row, column, length } = placeIn(line, found.index, text.length);
    const end = column + length - 1;
    return {
      text,
      range: {
        start: { x: column + 1, y: row + 1 },
        end: { x: (end % line.width) + 1, y: row + 1 + Math.floor(end / line.width) },
      },
    };
  });
}
