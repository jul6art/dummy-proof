import { join, sep } from 'node:path';
import { expect, it } from 'vitest';
import { fileOf } from '../electron/page.ts';

const root = join(sep, 'Apps', '100% a[b', 'ui');

it('finds the files of the interface', () => {
  expect(fileOf(root, 'dummy-proof://app/index.html')).toBe(join(root, 'index.html'));
  expect(fileOf(root, 'dummy-proof://app/media/a%20b.woff2?x#y')).toBe(join(root, 'media', 'a b.woff2'));
});

it('serves nothing else: not another host, not a file outside its folder', () => {
  for (const url of [
    'dummy-proof://other/index.html',
    'dummy-proof://app/..%2f..%2fsettings.json',
    'dummy-proof://app/..%5c..%5csettings.json',
    'dummy-proof://app/%2fetc%2fpasswd',
    'dummy-proof://app/a%00.js',
    'dummy-proof://app/%',
    'dummy-proof://app/',
  ]) {
    expect(fileOf(root, url), url).toBeUndefined();
  }
});
