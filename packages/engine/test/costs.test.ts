import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { costsAt, costsFile, costsIn, depths, proposalsToAsk, usualCosts } from '@dummy-proof/engine';
import { expect, it, onTestFinished } from 'vitest';

it('is as usual until the person chooses, and never under what the gate asks for', async () => {
  expect(usualCosts).toEqual({ proposals: 3, depth: 'standard', hasDrafters: true });
  expect(Math.min(...proposalsToAsk)).toBe(3);
  for (const nothing of [undefined, null, 'deep', [], { proposals: 2, depth: 'none', hasDrafters: 'no' }])
    expect(costsIn(nothing)).toEqual(usualCosts);
  for (const depth of depths) expect(costsIn({ depth })).toEqual({ ...usualCosts, depth });
  expect(costsIn({ proposals: 5, hasDrafters: false, statusLine: 'mine' })).toEqual({
    proposals: 5,
    depth: 'standard',
    hasDrafters: false,
  });
});

it('is read where the app keeps it, and by hand there is none', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'costs-'));
  onTestFinished(() => rm(folder, { recursive: true, force: true, maxRetries: 10 }));
  const file = join(folder, costsFile);
  expect(await costsAt(undefined)).toEqual(usualCosts);
  expect(await costsAt(file)).toEqual(usualCosts);
  await writeFile(file, '{ "proposals": 4');
  expect(await costsAt(file)).toEqual(usualCosts);
  await writeFile(file, '{ "proposals": 4 }');
  expect(await costsAt(file)).toEqual({ ...usualCosts, proposals: 4 });
});
