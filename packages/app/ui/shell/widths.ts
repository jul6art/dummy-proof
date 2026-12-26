import type { IUnicodeVersionProvider } from '@xterm/xterm';

const nothing = /^[\p{Mn}\p{Me}\p{Cf}]$/u;
const wide =
  /^[\p{Emoji_Presentation}\u1100-\u115f\u2329\u232a\u2e80-\u303e\u3041-\ua4cf\ua960-\ua97f\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1b000}-\u{1b2ff}\u{20000}-\u{3fffd}]$/u;

type Width = 0 | 1 | 2;

/** What a character lets the next one do: an emoji can change, be joined to another, or be half of a flag. */
const [alone, emoji, joined, halfFlag] = [0, 1, 2, 3];

const known = new Map<number, { width: Width; kind: number }>();

function about(code: number): { width: Width; kind: number } {
  let found = known.get(code);
  if (!found) {
    const character = String.fromCodePoint(code);
    const control = code < 0x20 || (code >= 0x7f && code < 0xa0);
    const width = control || nothing.test(character) ? 0 : wide.test(character) ? 2 : 1;
    const kind = /^\p{Regional_Indicator}$/u.test(character)
      ? halfFlag
      : // The digits too: some signs are a digit in a frame.
        /^\p{Emoji}$/u.test(character)
        ? emoji
        : alone;
    found = { width, kind };
    known.set(code, found);
  }
  return found;
}

/** How many cells a character takes: two for an emoji, as the agents count, where the terminal alone says one. */
export const widthOf = (code: number): Width => about(code).width;

const asEmoji = 0xfe0f;
const joiner = 0x200d;
const isTone = (code: number) => code >= 0x1f3fb && code <= 0x1f3ff;

export const widths: IUnicodeVersionProvider = {
  version: 'emoji',
  wcwidth: widthOf,
  // What the terminal expects packed in a number: whether the character joins the one before, their width, and
  // what we want to know when the next one comes.
  charProperties(code, before) {
    const { width, kind } = about(code);
    const [last, carried] = [before >> 3, (before >> 1) & 3];
    const pack = (next: number, cells: number, joins: boolean) => (next << 3) | (cells << 1) | Number(joins);
    if (carried > 0) {
      // Several characters, one sign: a sign shown as an emoji, a tone of skin, a family, a flag.
      if (last === emoji && (code === asEmoji || isTone(code))) return pack(emoji, 2, true);
      if (last === emoji && code === joiner) return pack(joined, carried, true);
      if (last === joined && kind === emoji) return pack(emoji, 2, true);
      if (last === halfFlag && kind === halfFlag) return pack(alone, 2, true);
      if (width === 0) return pack(last, carried, true);
    }
    return pack(kind, width, false);
  },
};
