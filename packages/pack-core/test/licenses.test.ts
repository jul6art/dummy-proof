import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const folder = fileURLToPath(new URL('../licenses/', import.meta.url));

/** Each text as it is published there, read on 2026-12-26. One sign more or less, and it is another license. */
const published: Record<string, [from: string, print: string]> = {
  'AGPL-3.0': [
    'https://www.gnu.org/licenses/agpl-3.0.txt',
    '0d96a4ff68ad6d4b6f1f30f713b18d5184912ba8dd389f86aa7710db079abcb0',
  ],
  'Apache-2.0': [
    'https://www.apache.org/licenses/LICENSE-2.0.txt',
    'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30',
  ],
  'GPL-3.0': [
    'https://www.gnu.org/licenses/gpl-3.0.txt',
    '3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986',
  ],
  // Its authors publish no file: this is the one of the list that everybody names it by.
  MIT: [
    'https://github.com/spdx/license-list-data/blob/main/text/MIT.txt',
    'b05785f9f18e6716bab63424b11454513b9943a222595b70411009202fc592b5',
  ],
  'MPL-2.0': [
    'https://www.mozilla.org/media/MPL/2.0/index.txt',
    '3f3d9e0024b1921b067d6f7f88deb4a60cbe7a78e76c64e3f1d7fc3b779b9d04',
  ],
};
/** Ours: they give no license, and say it. */
const own = ['all-rights-reserved.en', 'all-rights-reserved.fr'];

it('has the texts of the licenses as they are published', async () => {
  expect((await readdir(folder)).sort()).toEqual(
    [...Object.keys(published), ...own].map((name) => `${name}.txt`).sort(),
  );
  for (const [name, [from, print]] of Object.entries(published)) {
    const text = await readFile(`${folder}${name}.txt`);
    expect(createHash('sha256').update(text).digest('hex'), from).toBe(print);
  }
});

it('leaves a blank for the year and for who holds the rights, where one of them names somebody', async () => {
  for (const name of ['MIT', ...own]) {
    const text = await readFile(`${folder}${name}.txt`, 'utf8');
    expect(text.split('<year> <copyright holders>'), name).toHaveLength(2);
  }
});
