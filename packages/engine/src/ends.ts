// The ends of lines. On Windows, git writes the ones of that system in every text that it puts back in the project: a file
// is another one for the disk, and nobody has changed anything in it.
import { createHash } from 'node:crypto';

/** A text with the ends of lines that the engine writes. */
export const plain = (text: string): string => (text.includes('\r\n') ? text.replaceAll('\r\n', '\n') : text);

/** A text with the ends of lines of the one that it takes the place of, when it was written without looking at them. */
export const asBefore = (before: string, text: string): string =>
  /^[^\n]*\r\n/.test(before) && !text.includes('\r') ? text.replaceAll('\n', '\r\n') : text;

const [back, end] = [13, 10];
/** The signs without a drawing that a text has all the same, with the ends of its lines: \b, \t, \f and the escape. */
const usual = [8, 9, 12, 27, back, end];

/**
 * Whether git can have written these ends of lines: it changes the ones of a text alone, and all of them. A script that
 * another system than Windows would not start any more is not the same one.
 */
function isByGit(content: Uint8Array): boolean {
  if (process.platform !== 'win32' && content[0] === 35 && content[1] === 33) return false;
  if (content[0] === end) return false;
  let strange = 0;
  for (let i = 0; i < content.length; i++) {
    const sign = content[i] ?? 0;
    if (sign === 0 || (sign === back) !== (content[i + 1] === end)) return false;
    if (sign === 127 || (sign < 32 && !usual.includes(sign))) strange++;
  }
  return strange <= content.length >> 7;
}

/** The mark of a content, that is the same when git has written its ends of lines in the way of another system. */
export function digestOfContent(content: string | Uint8Array): string {
  const bytes =
    typeof content === 'string'
      ? Buffer.from(content)
      : Buffer.from(content.buffer, content.byteOffset, content.length);
  const hash = createHash('sha256');
  if (!bytes.includes('\r\n') || !isByGit(bytes)) return hash.update(bytes).digest('hex');
  // Byte by byte: what is not of any alphabet stays as it is.
  return hash.update(plain(bytes.toString('latin1')), 'latin1').digest('hex');
}
