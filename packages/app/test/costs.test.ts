import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { usualCosts } from '@dummy-proof/engine';
import { expect, it, onTestFinished } from 'vitest';
import { checkCosts, OwnCosts } from '../electron/costs.ts';
import { writeJson } from '../electron/files.ts';

const usual = { ...usualCosts, statusLine: '' };

it('comes back as it was written, and keeps what is readable of a damaged file', () => {
  const folder = mkdtempSync(join(tmpdir(), 'costs-'));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10 }));
  const file = join(folder, 'costs.json');
  const readCosts = (from: string) => new OwnCosts(from).get();
  expect(readCosts(file)).toEqual(usual);
  const said = { proposals: 4, depth: 'deep', hasDrafters: false, statusLine: 'my-line --short' };
  writeJson(file, said);
  expect(readCosts(file)).toEqual(said);
  writeFileSync(file, JSON.stringify({ proposals: 1, depth: 'light', statusLine: 4 }));
  expect(readCosts(file)).toEqual({ ...usual, depth: 'light' });
  writeFileSync(file, '{ "proposals": 4');
  expect(readCosts(file)).toEqual(usual);
});

it('refuses a message that is not that, and fewer proposals than the gate asks for', () => {
  expect(checkCosts({ ...usual, statusLine: '  my-line ' })).toEqual({ ...usual, statusLine: 'my-line' });
  const { hasDrafters: _, ...short } = usual;
  for (const wrong of [
    undefined,
    short,
    { ...usual, proposals: 2 },
    { ...usual, proposals: '4' },
    { ...usual, depth: 'none' },
    { ...usual, statusLine: 'a\0b' },
    { ...usual, statusLine: 'a'.repeat(2_001) },
    { ...usual, gates: 'none' },
  ])
    expect(() => checkCosts(wrong), JSON.stringify(wrong)).toThrow('Not costs');
});
