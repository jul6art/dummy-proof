import { execFileSync } from 'node:child_process';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));

it('holds data and no code outside its tests', () => {
  // What git would commit, not what the system or an editor leaves in the folder.
  const list = ['ls-files', '--cached', '--others', '--exclude-standard', '-z'];
  const files = execFileSync('git', list, { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  const shipped = files.filter((file) => !file.startsWith('test/'));
  expect(shipped).toContain('README.md');
  expect(shipped.filter((file) => !['.json', '.md', '.txt', '.yaml'].includes(extname(file)))).toEqual([]);
});
