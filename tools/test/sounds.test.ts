// The sounds are made as they are played: none is a file, whose rights and weight would have to be followed.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

it('has no audio file in the repository', () => {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const listed = ['ls-files', '-z', '--cached', '--others', '--exclude-standard'];
  const files = execFileSync('git', listed, { cwd: root, encoding: 'utf8' }).split('\0');
  expect(files).toContain('packages/app/ui/shell/sounds.ts');
  expect(files.filter((file) => /\.(aac|aiff?|flac|m4a|mid|mp3|ogg|opus|wav|weba)$/i.test(file))).toEqual([]);
});
