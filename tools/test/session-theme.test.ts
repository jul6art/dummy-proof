// The theme that the plugin brings to the agent, and the values that the terminal gives to its colours.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { numbered } from '../../packages/app/ui/shell/numbered.ts';

const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../../packages/${path}`, import.meta.url)), 'utf8');
const theme = JSON.parse(read('plugin/themes/dummy-proof.json')) as {
  base: string;
  overrides: Record<string, string>;
};
const tokens = new Map(
  [...read('app/ui/styles/tokens.css').matchAll(/--([\w-]+): light-dark\((#\w{6}), (#\w{6})\)/g)].map(
    ([, name = '', light = '', dark = '']) => [name, [light, dark] as const],
  ),
);
const pairOf = (name: string) => tokens.get(name) ?? expect.fail(`no token ${name}`);

function luminance(colour: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
    const part = Number.parseInt(colour.slice(at, at + 2), 16) / 255;
    return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
function contrast(one: string, other: string): number {
  const [low = 0, high = 0] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

describe('the theme of the agent', () => {
  const numbers = Object.values(theme.overrides).flatMap(
    (colour) => /^ansi256\((\d+)\)$/.exec(colour)?.[1] ?? [],
  );

  it('has no colour of its own: each one is a number of the terminal, that has a value for it', () => {
    // The rest of it is made of the sixteen first ones too.
    expect(theme.base).toBe('dark-ansi');
    for (const [name, colour] of Object.entries(theme.overrides))
      expect(colour, name).toMatch(
        /^ansi(256\(\d+\)|:(black|red|green|yellow|blue|magenta|cyan|white)(Bright)?)$/,
      );
    expect([...new Set(numbers)].sort()).toEqual(Object.keys(numbered).sort());
    for (const name of Object.values(numbered)) pairOf(name);
  });

  it.each([
    ['light', 0],
    ['dark', 1],
  ] as const)('is read on all that it paints: %s', (_, at) => {
    const [ground, text] = [pairOf('terminal')[at], pairOf('terminal-text')[at]];
    const written = new Set(['high', 'terminal-glow']);
    for (const name of Object.values(numbered)) {
      const colour = pairOf(name)[at];
      // A line around something is seen, and nothing is read in it.
      if (name === 'terminal-edge') expect(contrast(colour, ground), name).toBeGreaterThan(2);
      else
        expect(
          written.has(name) ? contrast(colour, ground) : contrast(text, colour),
          name,
        ).toBeGreaterThanOrEqual(4.5);
    }
  });
});
