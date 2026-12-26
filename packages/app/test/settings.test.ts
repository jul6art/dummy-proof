import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkSettings, defaultSettings, readSettings, writeSettings } from '../electron/settings.ts';

let folder: string;
let file: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'settings-'));
  file = join(folder, 'settings.json');
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

describe('the settings of the app', () => {
  it.each([
    [['fr-FR', 'en-US'], 'fr'],
    [['en-GB', 'fr-FR'], 'en'],
    [['de-DE', 'fr-FR'], 'en'],
    [[], 'en'],
  ])('start in the language of the system when it is one of the two: %j', (languages, expected) => {
    expect(defaultSettings(languages)).toEqual({ theme: 'system', language: expected });
  });

  it('come back as they were written, and leave no other file', () => {
    writeSettings(file, { theme: 'light', language: 'fr' });
    expect(readSettings(file, defaultSettings([]))).toEqual({ theme: 'light', language: 'fr' });
    expect(readdirSync(folder)).toEqual(['settings.json']);
  });

  it('fall back to the default when the file is missing or cut', () => {
    const start = defaultSettings(['fr']);
    expect(readSettings(file, start)).toEqual(start);
    writeFileSync(file, '{ "theme": "li');
    expect(readSettings(file, start)).toEqual(start);
    writeFileSync(file, 'null');
    expect(readSettings(file, start)).toEqual(start);
  });

  it('keep what is readable in a file with a value they do not know', () => {
    writeFileSync(file, JSON.stringify({ theme: 'sepia', language: 'fr', later: true }));
    expect(readSettings(file, defaultSettings([]))).toEqual({ theme: 'system', language: 'fr' });
  });

  it.each([
    undefined,
    null,
    'dark',
    {},
    { theme: 'dark' },
    { theme: 'sepia', language: 'en' },
    { theme: 'dark', language: 'de' },
    { theme: 'dark', language: 'en', path: '/' },
    { theme: ['dark'], language: 'en' },
  ])('refuse a message that is not settings: %j', (value) => {
    expect(() => checkSettings(value)).toThrow('Not settings');
  });

  it('are written as text a person can read', () => {
    writeSettings(file, { theme: 'dark', language: 'en' });
    expect(readFileSync(file, 'utf8')).toBe('{\n  "theme": "dark",\n  "language": "en"\n}\n');
  });
});
