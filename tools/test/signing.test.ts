import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { forgetEmpty } from '../signing.ts';

it('takes away each secret of the release that is empty, and keeps the ones that are there', () => {
  const release = readFileSync(new URL('../../.github/workflows/release.yml', import.meta.url), 'utf8');
  const steps = release.split('\n      - ').filter((step) => step.includes('run: npm run dist'));
  const names = steps.flatMap((step) =>
    [...step.matchAll(/^ {10}(\w+): \$\{\{ secrets\./gm)].map((one) => one[1] ?? ''),
  );
  expect(names).toContain('CSC_LINK');
  expect(names).toContain('APPLE_ID');

  const none: NodeJS.ProcessEnv = {
    PATH: '/bin',
    EMPTY: '',
    ...Object.fromEntries(names.map((name) => [name, ''])),
  };
  forgetEmpty(none);
  expect(none).toEqual({ PATH: '/bin', EMPTY: '' });

  const all: NodeJS.ProcessEnv = Object.fromEntries(names.map((name) => [name, 'given']));
  forgetEmpty(all);
  expect(Object.keys(all).sort()).toEqual([...new Set(names)].sort());
});
