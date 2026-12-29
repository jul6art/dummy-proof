import { describe, expect, it } from 'vitest';
import { asPaste } from '../electron/sessions.ts';
import { isTypedIn, typedWith } from '../electron/typed.ts';

const typed = (...keys: string[]) => keys.reduce(typedWith, '');

describe('what the person typed', () => {
  it('is what they see once they have corrected it', () => {
    expect(typed('Y', 'e', 'z', '\x7f', 's', '\r')).toBe('Yes\n');
    expect(typed('one two', '\x17', 'three')).toBe('one three');
    expect(typed('first\r', 'wrong', '\x15', 'right')).toBe('first\nright');
  });

  it('has the text of a paste, and neither the arrows, the mouse nor what the terminal says by itself', () => {
    expect(typed(asPaste('Two\nlines'))).toBe('Two\nlines');
    expect(
      typed(
        '\x1b[A',
        'o',
        '\x1b[<35;12;4M',
        '\x1b[I',
        'k',
        '\x1b]11;rgb:0/0/0\x07',
        '\x1bOP',
        '\x03',
        '\x1b',
      ),
    ).toBe('ok');
  });

  it('keeps no more than the last words', () => {
    expect(typed('a'.repeat(9_000), 'end')).toHaveLength(4_000);
  });
});

describe('an answer that the agent says is theirs', () => {
  const said = typed('Oui, prends la première — Élégante !\r');
  it.each([
    'oui prends la première',
    'prends la première',
    'ÉLÉGANTE',
    'Oui, prends la première — Élégante !',
  ])('is: %s', (words) => expect(isTypedIn(said, words)).toBe(true));
  it.each(['', '!', 'non', 'prends la deuxième', 'prem', 'première prends'])('is not: "%s"', (words) =>
    expect(isTypedIn(said, words)).toBe(false),
  );
});
