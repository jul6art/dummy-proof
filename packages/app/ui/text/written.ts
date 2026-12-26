/** Every sign that a terminal would obey, drawn: what a program printed is read here, and does nothing. */
export const drawn = (text: string): string =>
  text
    .replace(/\r\n/g, '\n')
    // biome-ignore lint/suspicious/noControlCharactersInRegex: they are what is looked for.
    .replace(/[\0-\x08\x0b-\x1f]/g, (char) => String.fromCodePoint(0x2400 + char.charCodeAt(0)))
    .replace(/[\x7f-\x9f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '\ufffd');

const lookalike = /[\p{Script=Cyrillic}\p{Script=Greek}]/u;
const hidden = /[\p{C}\p{Zl}\p{Zp}\p{Script=Cyrillic}\p{Script=Greek}]/gu;
const codeOf = (char: string): string => `\\u{${char.codePointAt(0)?.toString(16)}}`;

/**
 * An argument as it is: what has a space, what a screen would not show, or a letter that looks like another one, is
 * written out.
 */
const written = (one: string): string =>
  /^[\p{L}\p{N}_./:=@%+,-]+$/u.test(one) && !lookalike.test(one)
    ? one
    : JSON.stringify(one).replace(hidden, codeOf);

/** The words of somebody else that name a program: what looks like another letter, or is not seen, is written out. */
export const spelled = (text: string): string => text.replace(hidden, codeOf);

/** A command, each of its arguments written out. */
export const commandLine = (command: string[]): string => command.map(written).join(' ');
