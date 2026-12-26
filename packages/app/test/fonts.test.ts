import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const ui = fileURLToPath(new URL('../ui', import.meta.url));
const { resolve } = createRequire(import.meta.url);

it('ships each embedded font with its license', () => {
  const sheet = readFileSync(join(ui, 'styles/fonts.css'), 'utf8');
  const fonts = [...new Set([...sheet.matchAll(/@fontsource\/([\w-]+)\//g)].map(([, name]) => name))];
  expect(fonts.length).toBeGreaterThan(0);
  expect(readdirSync(join(ui, 'licenses')).sort()).toEqual(fonts.map((name) => `${name}.txt`).sort());
  for (const name of fonts) {
    const license = readFileSync(resolve(`@fontsource/${name}/LICENSE`), 'utf8');
    expect(license).toContain('SIL OPEN FONT LICENSE');
    expect(readFileSync(join(ui, 'licenses', `${name}.txt`), 'utf8')).toBe(license);
  }
});
